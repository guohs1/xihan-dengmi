"""Offline tests for a rebuild in a disposable data directory."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import build_bigdata as build
import build_learning as learning
import json


class RebuildTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        root = Path(folder.name)
        self.data = root / "data"
        self.data.mkdir()
        for name in ["learning.json", "notes.json", "riddles-90.json", "meta.json"]:
            (self.data / name).write_text("baseline")
        for name in ["raw/CC-Riddle/CC-Riddle.jsonl", "raw/chinese-xinhua/data/xiehouyu.json",
                     "raw/makemeahanzi/dictionary.txt", "raw/chinese-xinhua/data/word.json",
                     "correspondence-tables.json", "handbook01/cases.jsonl", "kb.json"]:
            path = root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.touch()
        mock = patch.multiple(build, DATA=root, OUT=self.data, KB=root / "kb.json")
        mock.start()
        self.addCleanup(mock.stop)

    def test_preserve(self):
        with patch.object(build, "_build", lambda: build.dump("meta.json", {})):
            build.main()
        for name in ["learning.json", "notes.json"]:
            self.assertEqual((self.data / name).read_text(), "baseline")
        self.assertFalse((self.data / "riddles-90.json").exists())
        self.assertEqual((self.data / "meta.json").read_text(), "{}")

    def test_review_generation(self):
        source = self.data / "sample.json"
        output = self.data / "learning.json"
        source.write_text(json.dumps([
            dict(face="甲", answer="一", explain="A", state="pending", enabled=True),
            dict(face="乙", answer="二", explain="B", state="approved"),
            dict(face="丙", answer="三", explain="C", state="approved", enabled=False),
            dict(face="丁", answer="四", state="approved"),
            dict(face="戊", answer="五", explain="D")
        ]), encoding="utf-8")
        with patch.multiple(learning, SRC=source, OUT=output):
            rows = learning.main()["items"]
            self.assertEqual([r["enabled"] for r in rows], [False, True, False, False, False])
            self.assertEqual(rows[0]["state"], "pending")
            saved = output.read_bytes()
            with patch.object(Path, "replace", side_effect=OSError("interrupted")):
                with self.assertRaises(OSError):
                    learning.main()
            self.assertEqual(output.read_bytes(), saved)

    def test_rollback(self):
        rename = Path.rename
        def interrupted(path, dest):
            if path.name == "next":
                raise OSError("interrupted")
            return rename(path, dest)
        with patch.object(build, "_build", lambda: build.dump("meta.json", {})), patch.object(Path, "rename", interrupted):
            with self.assertRaises(OSError):
                build.main()
        self.assertEqual((self.data / "meta.json").read_text(), "baseline")
        self.assertEqual(build.OUT, self.data)


if __name__ == "__main__":
    unittest.main()
