import json
import unittest
from unittest.mock import patch

from check_holdout import fingerprint, guard
from review_issue import extract, prepare, SCHEMA


class Review(unittest.TestCase):
    def setUp(self):
        self.item = dict(face="雁字远来", cat="二字词", answer="来信", explain="雁字借代书信。",
                         methods=["m01"], source="用户纠错", enabled=False, status="pending",
                         state="pending", typeTags=["其他"], errorTags=["别解"],
                         transfer=dict(kind="image", trigger="雁字", target="书信"))
        self.pack = dict(schema=SCHEMA, items=[self.item])
        self.text = "待审\n~~~json\n" + json.dumps(self.pack) + "\n~~~"

    def test_review(self):
        out = prepare(extract(self.text), [], 123)
        self.assertEqual(out["batch"], "issue-123")
        self.assertTrue(out["enabled"])
        self.assertEqual(out["state"], "approved")
        self.assertEqual(out["transfer"], self.item["transfer"])
        with self.assertRaises(ValueError):
            prepare(self.pack, [dict(face="雁 字，远来！")], 123)
        with self.assertRaises(ValueError):
            extract(self.text + "\n" + self.text)

    def test_untrusted(self):
        for key, bad in (("enabled", True), ("status", "approved"), ("state", "approved"),
                         ("explain", "<tag>"), ("explain", "api_key=private"), ("prompt", "private"),
                         ("source", "模型反推"), ("transfer", {"kind": "image"}), ("methods", ["m41"])):
            with self.subTest(key=key), self.assertRaises(ValueError):
                prepare(dict(self.pack, items=[dict(self.item, **{key: bad})]), [], 9)

    def test_holdout(self):
        with patch("check_holdout.LOCK", {fingerprint("Ａ，乙"):"locked"}):
            with self.assertRaises(ValueError):
                guard("A 乙！")


if __name__ == "__main__":
    unittest.main()
