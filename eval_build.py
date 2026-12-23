"""Offline tests for a rebuild in a disposable data directory."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import build_bigdata as build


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
