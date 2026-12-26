#!/usr/bin/env python3
"""把 learn/corpus.json（经验库源数据，可手改）校验、去重、统一字段，生成 data/learning.json。

经验库是站点的「已学会的解析」：每条 = 谜面 / 谜目 / 谜底 / 方法 / 解析。
页面「经验库」新增或导入的谜题存本机 localStorage，导出 JSON 后并入本文件 items，
再跑本脚本即可全站共享（data/learning.json 是生成物，不要手改）。

校验：必填字段、面底是否相犯、method 名称能否映射到 m01–m40；不通过的在终端报警并跳过。
推断：methods 留空的条目，由前端学习内核从解析文本自动推断（这里只做字段归一）。
"""
import json, pathlib, re, sys, datetime
from check_holdout import guard

ROOT = pathlib.Path(__file__).parent
SRC = ROOT / "learn" / "corpus.json"
OUT = ROOT / "data" / "learning.json"
VERSION = "4.3.0"

PUNCT = r"[\s，。、·・；：！？,.!?;:\"'“”‘’（）()《》〈〉「」『』]"


def norm(s):
    return re.sub(PUNCT, "", str(s or "")).strip()


def load_method_names():
    """从 data.js（生成物，只读）取 m01–m40 的标题，用于校验/回填方法名。"""
    p = ROOT / "data.js"
    names = {}
    if not p.exists():
        return names
    txt = p.read_text(encoding="utf-8")
    i = txt.find("{")
    if i < 0:
        return names
    try:
        d = json.loads(txt[i:].rstrip().rstrip(";"))
    except Exception:
        return names
    for u in d.get("units", []):
        if u.get("id", "").startswith("m"):
            names[u["id"]] = re.sub(r"^\d+\.", "", u["title"])
    return names


def method_id_of(x, names):
    x = str(x or "").strip()
    if re.fullmatch(r"m(?:0[1-9]|[1-3]\d|40)", x):
        return x
    for mid, title in names.items():
        if x and (x == title or x == re.sub(r"法$", "", title) + "法" or x == re.sub(r"法$", "", title)):
            return mid
    return ""


def main():
    if not SRC.exists():
        print(f"[skip] 未找到 {SRC}")
        return
    src = json.loads(SRC.read_text(encoding="utf-8"))
    raw = src if isinstance(src, list) else src.get("items", [])
    if not isinstance(raw, list):
        raise ValueError("items 必须为数组")
    names = load_method_names()

    items, seen, skipped, warned = [], set(), [], []
    for i, it in enumerate(raw):
        if not isinstance(it, dict):
            skipped.append(f"#{i + 1} 条目必须是对象")
            continue
        face = re.sub(r"^[「『“\"《]+|[」』”\"》]+$", "", str(it.get("face", "")).strip())
        cat = str(it.get("cat", it.get("category", ""))).strip()
        answer = str(it.get("answer", "")).strip()
        explain = str(it.get("explain", it.get("explanation", ""))).strip()
        label = f"#{i + 1}「{face or '?'}」"
        if not face or not answer:
            skipped.append(f"{label} 缺谜面或谜底")
            continue
        guard(face)
        key = (norm(face), norm(cat))
        if key in seen:
            skipped.append(f"{label} 重复（同面同目）")
            continue
        methods, bad = [], []
        for m in it.get("methods", []) or []:
            mid = method_id_of(m, names)
            (methods if mid else bad).append(mid or m)
        if bad:
            warned.append(f"{label} 方法名无法对应 m01–m40：{'、'.join(map(str, bad))}（已忽略）")
        share = [ch for ch in norm(answer) if ch in norm(face)]
        if share:
            warned.append(f"{label} 面底相犯（底含面中字「{'、'.join(sorted(set(share)))}」）")
        if not explain:
            warned.append(f"{label} 无解析，只能作相似例，无法提供扣合经验")
        seen.add(key)
        state = it.get("state") or it.get("status") or ("approved" if it.get("enabled") is True else "pending")
        if "status" in it and it["status"] != state:
            state = "pending"
        if state not in ("approved", "pending", "disabled", "rejected"):
            state = "pending"
        items.append({
            "state": state, "status": state,
            **{k: it[k] for k in ("typeTags", "errorTags", "batch", "transfer") if k in it},
            "enabled": bool(explain and state == "approved" and it.get("enabled") is not False),
            "id": f"L{len(items) + 1:03d}",
            "face": face,
            "cat": cat,
            "answer": answer,
            "methods": methods,
            "methodNames": [names.get(m, m) for m in methods],
            "explain": explain,
            "source": str(it.get("source", "经验库")).strip() or "经验库",
            "at": str(it.get("at", "")).strip(),
        })

    hist_m, hist_c, hist_s = {}, {}, {}
    for it in items:
        for m in it["methods"]:
            hist_m[m] = hist_m.get(m, 0) + 1
        hist_c[it["cat"]] = hist_c.get(it["cat"], 0) + 1
        hist_s[it["source"]] = hist_s.get(it["source"], 0) + 1

    data = {
        "version": VERSION,
        "schema": "dengmi-learning-1",
        "built": datetime.date.today().isoformat(),
        "count": len(items),
        "items": items,
        "stats": {"methods": hist_m, "cats": hist_c, "sources": hist_s},
    }
    if "--check" in sys.argv:
        old = json.loads(OUT.read_text(encoding="utf8"))
        if skipped or dict(old, built=data["built"]) != data:
            raise ValueError("语料重复、格式错误或需重新生成 data/learning.json")
        return data
    OUT.parent.mkdir(parents=True, exist_ok=True)
    import tempfile
    with tempfile.NamedTemporaryFile("w", dir=OUT.parent, delete=False, encoding="utf-8") as tmp:
        pending = pathlib.Path(tmp.name)
        try:
            json.dump(data, tmp, ensure_ascii=False, separators=(",", ":"))
        except Exception:
            tmp.close()
            pending.unlink(missing_ok=True)
            raise
    try:
        pending.replace(OUT)
    finally:
        pending.unlink(missing_ok=True)

    for s in skipped:
        print(f"[skip] {s}")
    for w in warned:
        print(f"[warn] {w}")
    print(f"learning items={len(items)}（跳过 {len(skipped)}，警告 {len(warned)}）"
          f" 方法覆盖 {len(hist_m)} 种 -> {OUT} {OUT.stat().st_size}B")
    return data


if __name__ == "__main__":
    main()
