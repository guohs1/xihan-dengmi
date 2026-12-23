#!/usr/bin/env python3
"""把 ~/workspace/dengmi-data/ 的已下载数据清洗去重、字段统一，生成站内分片数据 data/*.json。

来源与许可证（站内使用说明页同步标注）：
- CC-Riddle 字谜 27,517 条（human/gen），CC BY-NC-SA 4.0，仅非商业；
- Make Me a Hanzi dictionary.txt 9,574 字（部件 IDS/拼音/部首），LGPL v3+；
- chinese-xinhua word.json 16,142 字（笔画/拼音/部首/繁体）、xiehouyu.json 14,032 歇后语，
  仓库 MIT，但数据为网上抓取整理、原注无商业目的；
- correspondence-tables.json 自整理对应表；
- handbook01 手册 29 例（3 用户给定 / 19 推断 / 7 待核，待核 answer 留空、candidate 为候选）。
BiRdQA 未收录：官方需填申请表单获取，无公开直下渠道。

分片策略：字谜/歇后语/汉字各按 2000 条顺序切分片 JSON，前端按需 fetch；
题库浏览只取当前页所在分片，关键词搜索/相似检索才并行取全部分片（SW 运行时缓存）。
汉字字段精简为数组 [字, 拼音, 部件IDS, 部首, 笔画, 繁体(同形则空)]。
"""
import json, pathlib, re, shutil, tempfile, os

DATA = pathlib.Path(os.environ.get("DENGMI_DATA", pathlib.Path.home() / "workspace/dengmi-data"))
KB = pathlib.Path(os.environ.get("DENGMI_KB", pathlib.Path.home() / "workspace/dengmi/灯谜知识库.json"))
OUT = pathlib.Path(__file__).parent / "data"
CHUNK = 2000
VERSION = "2.1.0"

def norm(s):
    return re.sub(r"[\s，。、·・；：！？,.!?;:\"“”''（）()《》〈〉]", "", str(s or "")).strip()

def dump(name, obj):
    p = OUT / name
    p.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return p.stat().st_size

def shards(prefix, items):
    names, sizes = [], []
    for i in range(0, len(items), CHUNK):
        name = f"{prefix}-{i // CHUNK:02d}.json"
        sizes.append(dump(name, {"items": items[i:i + CHUNK]}))
        names.append(name)
    return names, sizes

def main():
    # 安全修复：构建前校验源文件齐全，生成到临时目录，全部成功后切换 data/，
    # 构建中途失败不破坏现有数据。
    global OUT
    required = [DATA / "raw/CC-Riddle/CC-Riddle.jsonl",
                DATA / "raw/chinese-xinhua/data/xiehouyu.json",
                DATA / "raw/makemeahanzi/dictionary.txt",
                DATA / "raw/chinese-xinhua/data/word.json",
                DATA / "correspondence-tables.json",
                DATA / "handbook01/cases.jsonl",
                KB]
    missing = [str(x) for x in required if not x.exists()]
    if missing:
        raise SystemExit("源文件缺失，终止构建（现有 data/ 未动）: " + ", ".join(missing))
    real_out = OUT
    # Keep unrelated files (including the independent learning corpus).
    with tempfile.TemporaryDirectory(dir=real_out.parent, prefix=".shards-") as scratch:
        stage = pathlib.Path(scratch) / "next"
        backup = real_out.with_name(real_out.name + ".backup")
        if backup.exists():
            raise FileExistsError(f"请检查未清理的上次构建备份: {backup}")
        stage.mkdir()
        try:
            OUT = stage
            _build()
        finally:
            OUT = real_out
        if not (stage / "meta.json").is_file():
            raise RuntimeError("分片索引未生成")
        if real_out.exists():
            for src in real_out.iterdir():
                if src.name in ("meta.json", "extra.json") or re.fullmatch(
                        r"(riddles|xiehouyu|hanzi)-\d+\.json", src.name):
                    continue
                if src.is_symlink():
                    raise ValueError(f"请先检查数据目录中的符号链接: {src.name}")
                (shutil.copytree if src.is_dir() else shutil.copy2)(src, stage / src.name)
            real_out.rename(backup)
        try:
            stage.rename(real_out)
        except BaseException:
            if backup.exists():
                backup.rename(real_out)
            raise
        if backup.exists():
            shutil.rmtree(backup)

def _build():

    # ---- CC-Riddle 字谜：清洗去重（同谜面+谜底保留 human）----
    raw = [json.loads(l) for l in (DATA / "raw/CC-Riddle/CC-Riddle.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
    seen, riddles = {}, []
    for x in raw:
        face, ans, src = str(x["question"]).strip(), str(x["answer"]).strip(), x["source"]
        if not face or not ans:
            continue
        key = (norm(face), ans)
        if key in seen:
            if seen[key][2] == "g" and src == "human":  # human 覆盖 gen
                seen[key][2] = "h"
            continue
        item = [face, ans, "h" if src == "human" else "g"]
        seen[key] = item
        riddles.append(item)
    n_human = sum(1 for r in riddles if r[2] == "h")

    # ---- 歇后语：去重 ----
    xh_raw = json.loads((DATA / "raw/chinese-xinhua/data/xiehouyu.json").read_text(encoding="utf-8"))
    seen, xiehouyu = set(), []
    for x in xh_raw:
        face, ans = str(x["riddle"]).strip(), str(x["answer"]).strip()
        if not face or not ans or (norm(face), norm(ans)) in seen:
            continue
        seen.add((norm(face), norm(ans)))
        xiehouyu.append([face, ans])

    # ---- 汉字库：makemeahanzi（部件/拼音/部首）+ xinhua（笔画/拼音/部首/繁体）合并 ----
    hanzi = {}
    for l in (DATA / "raw/makemeahanzi/dictionary.txt").read_text(encoding="utf-8").splitlines():
        if not l.strip():
            continue
        x = json.loads(l)
        hanzi[x["character"]] = {
            "pinyin": "/".join(x.get("pinyin") or []),
            "decomp": x.get("decomposition", ""),
            "radical": x.get("radical", ""),
            "strokes": 0, "oldword": "",
        }
    for x in json.loads((DATA / "raw/chinese-xinhua/data/word.json").read_text(encoding="utf-8")):
        ch = x["word"]
        e = hanzi.setdefault(ch, {"pinyin": "", "decomp": "", "radical": "", "strokes": 0, "oldword": ""})
        if x.get("pinyin"):
            e["pinyin"] = x["pinyin"]
        if not e["radical"]:
            e["radical"] = x.get("radicals", "")
        try:
            e["strokes"] = int(x.get("strokes") or 0)
        except ValueError:
            e["strokes"] = 0
        if x.get("oldword") and x["oldword"] != ch:
            e["oldword"] = x["oldword"]
    hanzi_items = [[ch, e["pinyin"], e["decomp"], e["radical"], e["strokes"], e["oldword"]]
                   for ch, e in sorted(hanzi.items(), key=lambda kv: ord(kv[0][0]))]

    # ---- 对应表：展平成线索词条目 {w 词, k 类别, r 对应关系, m 推荐方法ids} ----
    corr_src = json.loads((DATA / "correspondence-tables.json").read_text(encoding="utf-8"))
    corr, corr_seen = [], set()
    def add_corr(word, kind, rel, methods):
        word = str(word or "").strip()
        if not word or (word, kind, rel) in corr_seen:
            return
        corr_seen.add((word, kind, rel))
        corr.append({"w": word, "k": kind, "r": rel, "m": methods})
    for it in corr_src["dizhi_shengxiao"]["items"]:
        rel = (f"地支「{it['dizhi']}」↔生肖「{it['shengxiao']}」（{it['chenghu']}），五行{it['wuxing']}，"
               f"方位{it['fangwei']}，{it['shichen']}；{it['xieyin_hint']}")
        for w in (it["chenghu"], it["dizhi"], it["shengxiao"]):
            add_corr(w, "地支生肖", rel, ["m19", "m26"])
    for it in corr_src["tiangan"]["items"]:
        rel = f"天干「{it['gan']}」五行{it['wuxing']}（{it['yinyang']}干），方位{it['fangwei']}；{it['xieyin_hint']}"
        add_corr(it["gan"], "天干", rel, ["m19", "m26"])
    for it in corr_src["wuxing"]["items"]:
        rel = (f"五行「{it['wuxing']}」：五色{it['wuse']}、五方{it['wufang']}、五季{it['wuji']}、"
               f"五脏{it['wuzang']}、五味{it['wuwei']}、五音{it['wuyin']}；天干{it['tiangan']}，地支{it['dizhi']}，生肖{it['shengxiao']}")
        for key in ("wuxing", "wuse", "wufang", "wuji", "wuzang", "wuwei", "wuyin"):
            for w in re.split(r"[、，,]", it[key]):
                add_corr(re.sub(r"（.*?）", "", w), "五行对应", rel, ["m19"])
    sk = corr_src["wuxing_shengke"]
    for p in sk["xiangsheng"]["pairs"]:
        add_corr(f"{p['sheng']}生{p['bei_sheng']}", "五行生克", f"五行相生：{sk['xiangsheng']['chain']}（{p['explanation']}）", ["m19", "m30"])
    for p in sk["xiangke"]["pairs"]:
        add_corr(f"{p['ke']}克{p['bei_ke']}", "五行生克", f"五行相克：{sk['xiangke']['chain']}（{p['explanation']}）", ["m19", "m30"])
    for it in corr_src["diming_jiancheng"]["shengji"]:
        rel = f"「{it['name']}」简称{'/'.join(it['jiancheng'])}" + (f"；{it['note']}" if it.get("note") else "")
        for w in it["jiancheng"] + [it["name"]]:
            add_corr(w, "地名简称", rel, ["m19"])
    for it in corr_src["diming_jiancheng"]["chengshi_biecheng"]:
        rel = f"「{it['city']}」别称{'/'.join(it['biecheng'])}" + (f"；{it['note']}" if it.get("note") else "")
        for w in it["biecheng"] + [it["city"]]:
            add_corr(w, "城市别称", rel, ["m19"])
    for it in corr_src["nianling_biecheng"]["items"]:
        rel = f"年龄别称「{it['biecheng']}」指{it['age']}（{it['applicable']}）；{it['source']}"
        add_corr(it["biecheng"], "年龄别称", rel, ["m19"])
    for s in corr_src["jiedai"]["sets"]:
        rel = f"借代集「{s['name']}」：{s['benyi']}。{s['yongtu']}"
        for w in s["words"]:
            add_corr(w, "借代集·" + s["name"], rel, ["m19"])
    for it in corr_src["jianfan_shili"]["items"]:
        rel = f"简「{it['jian']}」↔繁{'/'.join(it['fan'])}；{it['note']}"
        for w in [it["jian"]] + it["fan"]:
            add_corr(w, "简繁示例", rel, ["m39"])
    corr.sort(key=lambda e: -len(e["w"]))

    # ---- 手册01：29 例（状态如实标注，待核不冒充确解）+ 迁移信号 + 系统提示词 ----
    cases = []
    for l in (DATA / "handbook01/cases.jsonl").read_text(encoding="utf-8").splitlines():
        if not l.strip():
            continue
        c = json.loads(l)
        note = ""
        if c["id"] == 28:
            note = "与站内原有例谜分歧：站内原题（用户出题）谜底「运」，手册候选「吴」（待核，运的证据不足）；两说并存，勿当确解。"
        if c["id"] == 29:
            note = "待核：候选「懂」中艹与「往」未解释，证据不足，勿当确解。"
        cases.append({"id": c["id"], "clue": c["clue"], "target": c["target"],
                      "methods": c.get("methods", []), "status": c["status"],
                      "answer": c.get("answer"), "candidate": c.get("candidate"),
                      "explanation": c.get("explanation", ""), "note": note})
    signals = [
        {"words": ["初", "先", "头", "终", "下", "边"], "op": "取首/取末/取边：分别试首笔、完整偏旁和末部；连续几个字优先取同一位置（一提示字可管多字）",
         "methods": ["m05", "m06", "m08"]},
        {"words": ["去", "付出", "落", "游", "飘", "行"], "op": "减损：辨清删什么、从哪删，先做减法再组字",
         "methods": ["m03", "m04"]},
        {"words": ["改革", "乱", "花", "动"], "op": "重组：试上下、左右、穿插和移笔，对比剩余部件",
         "methods": ["m09", "m36", "m01"]},
        {"words": ["如何", "什么", "哪", "谁", "吗", "呢", "地名"], "op": "别解：问句/常用词/地名改读成组字指令、动宾短语或简称（地名简称查对应表）",
         "methods": ["m18", "m15", "m19"]},
        {"words": ["“", "”", "《", "》", "‘", "’"], "op": "用典场景：引号/诗词同时比较原句画面和上下文，能直接解释时不必补句",
         "methods": ["m25", "m23"]},
        {"words": ["头", "会", "合", "去", "入", "上下", "左右", "前后"], "op": "操作词先行（u45）：头/会/合/去/入/方位先按离合操作处理（取首笔/部件会合/增减/方位），不要先读成普通语义；看提示定方法、会意放最后（u46）",
         "methods": ["m01", "m03", "m08"]},
        {"words": ["冠性别", "功能二", "笔画"], "op": "格式条件：冠性别、功能二、笔画数等谜目格式是必须满足的条件（在谜目里核对）",
         "methods": ["m37", "m30"], "scope": "cat"},
    ]
    prompt = (
        "你是中文灯谜解题助手。先核对谜目、字数、笔画与附加条件。按谜面解释取舍与组合，给出可复核的简短解析。"
        "推断须注明，证据不足时标明缺口，不伪造出处。\n"
        "题目有指定谜法时优先遵守。先尝试正常断句和一种不同的断句（两种断句）。选出有提示词支撑的部件，"
        "检查同一字是否被重复使用（查重复用字），特别留意一个提示词管多个字的情况。可以比较不同候选，"
        "回答只保留最有根据的一解和必要的疑点。不要因为候选刚好符合笔画就倒造取字规则。\n"
        "回答先给谜底或暂猜。用“原文片段 → 操作 → 所得部件”展示关键步骤。最后核对谜目。"
        "未能解释的关键笔画、身份或出处要说清。收到纠正时保留旧候选和失败原因，再核验新解。"
        "不要对每次提问都承诺已经学会。"
    )
    # 新版知识库：analysisTemplate + 错题复盘纪律 + 实测确认答案（assistantGuess 是错答，绝不当标准答案）
    kb = json.loads(KB.read_text(encoding="utf-8"))
    template = kb["devSpec"].get("analysisTemplate", {})
    discipline = (
        "错题复盘纪律（u44–u47，20条实测仅2.5/20）：三类错误——①整句会意不拆底（系统性错误）"
        "②离合拼错部件未重组验证 ③谜目限定未用足、未先枚举候选集。"
        "修正流程：判类→谜目枚举候选→查谜格→假设谜底逐字拆开与谜面分段一一映射→每字每段有着落→重组验证→"
        "整句语义只作最后校验，不作生成依据。操作词先行：面中头/会/合/去/入/上下左右/前后先按离合操作处理（u45）；"
        "看提示定方法、会意放最后：题目明说会意才用会意，没提先离合/谐音/借代/用典/象形/谜格（u46，supersede 并行表述）；"
        "行是减损操作词，借代+减损可组合，生僻字不排除（u47）；"
        "时效性谜目（APP/新闻人物/新词）候选池须含新事物。把握低先声明存疑，不凑答案。"
    )
    confirmed = {}
    for it in kb.get("riddleRegistry", {}).get("userTest20", {}).get("items", []):
        confirmed[norm(it["face"])] = it["answer"]
    for key in ("userTestQianwen", "userTestNu", "userTestE"):
        it = kb.get("riddleRegistry", {}).get(key)
        if it:
            confirmed[norm(it["face"])] = it["answer"]
    for c in cases:
        ans = confirmed.get(norm(c["clue"]))
        if ans:
            mine = c["answer"] or c["candidate"] or ""
            tag = "与手册一致" if norm(mine) == norm(ans) else "手册为推断/候选，与实测确认答案不同，以实测为准"
            c["note"] = ((c["note"] + " ") if c["note"] else "") + f"实测确认答案「{ans}」（用户公布，{tag}）。"
    extra = {"version": VERSION, "corr": corr, "cases": cases, "signals": signals, "prompt": prompt,
             "template": template, "discipline": discipline,
             "kb": {"units": len(kb["units"]), "relations": len(kb["relations"]),
                    "quiz": len(kb["quiz"]), "sources": len(kb["meta"]["sources"]),
                    "schema": kb["meta"].get("schema", "")}}
    extra_size = dump("extra.json", extra)

    r_names, r_sizes = shards("riddles", riddles)
    x_names, x_sizes = shards("xiehouyu", xiehouyu)
    h_names, h_sizes = shards("hanzi", hanzi_items)
    meta = {
        "version": VERSION,
        "counts": {"riddles": len(riddles), "riddlesHuman": n_human, "riddlesGen": len(riddles) - n_human,
                   "xiehouyu": len(xiehouyu), "hanzi": len(hanzi_items),
                   "corr": len(corr), "cases": len(cases)},
        "shards": {"riddles": r_names, "xiehouyu": x_names, "hanzi": h_names},
        "chunk": CHUNK,
    }
    meta_size = dump("meta.json", meta)
    total = sum(r_sizes) + sum(x_sizes) + sum(h_sizes) + extra_size + meta_size
    print(f"riddles={len(riddles)} (human {n_human} + gen {len(riddles)-n_human}, 原 {len(raw)} 去重 {len(raw)-len(riddles)}) "
          f"shards={len(r_names)} sizes={min(r_sizes)}-{max(r_sizes)}B")
    print(f"xiehouyu={len(xiehouyu)} (原 {len(xh_raw)}) shards={len(x_names)} sizes={min(x_sizes)}-{max(x_sizes)}B")
    print(f"hanzi={len(hanzi_items)} shards={len(h_names)} sizes={min(h_sizes)}-{max(h_sizes)}B")
    print(f"corr={len(corr)} cases={len(cases)} extra={extra_size}B meta={meta_size}B")
    print(f"data total={total}B ({total/1024:.0f}KB)")

if __name__ == "__main__":
    main()
