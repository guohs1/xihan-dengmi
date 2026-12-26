"""Import one reviewed submission into a PR workspace. Treat all Issue fields as data."""
import argparse
import json
import re
import sys
from build_learning import SRC
from check_holdout import guard, fingerprint

SCHEMA = "dengmi-learning-corpus-1"
FIELDS = {"face", "cat", "answer", "explain", "source", "state", "status", "enabled",
          "typeTags", "errorTags", "methods", "transfer"}
UNSAFE = re.compile(r"[\x00-\x1f<>\x7f\x60\u202a-\u202e\u2066-\u2069]|://|@|sk-[a-z0-9_-]{8}|(?:gh[pousr]_|github_pat_)|bearer\s|api[_ -]?key", re.I)


def safe(value, limit):
    if not isinstance(value, str) or not value.strip() or len(value) > limit or UNSAFE.search(value):
        raise ValueError("字段为空、过长或包含敏感标记")
    return value.strip()


def extract(body):
    blocks = re.findall(r"^~~~json\s*\n(.*?)^~~~\s*$|^```json\s*\n(.*?)^```\s*$",
                        body.replace("\r", ""), re.M | re.S)
    if len(blocks) != 1:
        raise ValueError("需要一段 JSON")
    return json.loads("".join(blocks[0]))


def prepare(pack, rows, issue):
    if not isinstance(pack, dict) or pack.get("schema") != SCHEMA or not isinstance(pack.get("items"), list) or len(pack["items"]) != 1:
        raise ValueError("一次仅审一题")
    x = pack["items"][0]
    if not isinstance(x, dict) or set(x) - FIELDS or x.get("status") != "pending" or x.get("state") != "pending" or x.get("enabled") is not False:
        raise ValueError("只接收待审字段")
    y = {k: safe(x.get(k), n) for k, n in (("face", 120), ("cat", 60), ("answer", 80), ("explain", 900))}
    if x.get("source") != "用户纠错" or len(y["explain"]) < 4:
        raise ValueError("先人工补齐可信解析并确认来源")
    guard(y["face"])
    if any(fingerprint(r["face"]) == fingerprint(y["face"]) for r in rows):
        raise ValueError("已有相同谜面，请复核旧记录")
    for key in ("methods", "typeTags", "errorTags"):
        tags = x.get(key, [])
        if not isinstance(tags, list) or len(tags) > 8:
            raise ValueError("标签格式异常")
        y[key] = [safe(t, 20) for t in tags]
    if not all(re.fullmatch("m(?:0[1-9]|[1-3][0-9]|40)", t) for t in y["methods"]):
        raise ValueError("方法编号无效")
    if "transfer" in x:
        t = x["transfer"]
        if not isinstance(t, dict) or set(t) != {"kind", "trigger", "target"} or t["kind"] not in ("image", "group", "grid", "negative"):
            raise ValueError("迁移模板格式异常")
        if not all(re.fullmatch("[一-鿿]{1,8}", safe(t[k], 8)) for k in ("trigger", "target")) or t["trigger"] not in y["face"]:
            raise ValueError("触发词或目标无效")
        if t["kind"] == "group" and t["target"] not in ("去首", "去尾", "去首尾"):
            raise ValueError("分组操作无效")
        if t["kind"] == "grid" and t["target"] not in ("卷帘格", "秋千格", "脱靴格", "脱帽格", "调尾格", "掉首格"):
            raise ValueError("谜格无效")
        y["transfer"] = t
    return dict(y, state="approved", status="approved", enabled=True,
                batch=f"issue-{issue}", source=f"GitHub #{issue}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--issue", type=int, required=True)
    args = parser.parse_args()
    event = json.load(sys.stdin)
    if args.issue < 1 or event.get("number") != args.issue or "pull_request" in event or event.get("state") != "open":
        raise ValueError("需要本仓库一个打开的 Issue")
    corpus = json.loads(SRC.read_text(encoding="utf8"))
    corpus["items"].append(prepare(extract(event["body"]), corpus["items"], args.issue))
    SRC.write_text(json.dumps(corpus, ensure_ascii=False, indent=1) + "\n", encoding="utf8")


if __name__ == "__main__":
    main()
