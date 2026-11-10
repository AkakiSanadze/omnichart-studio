import os
import tempfile
import unittest
import json
from backend.database import init_db, get_workspaces, save_workspace, delete_workspace, activate_workspace, DEFAULT_PANES
from backend.market_data import get_klines

class TestNewFeatures(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp_fd, cls.tmp_db = tempfile.mkstemp(suffix=".db")
        os.close(cls.tmp_fd)
        cls._orig_env = os.environ.get("OMNICHART_DB_PATH")
        os.environ["OMNICHART_DB_PATH"] = cls.tmp_db
        init_db(cls.tmp_db)

    @classmethod
    def tearDownClass(cls):
        if cls._orig_env is not None:
            os.environ["OMNICHART_DB_PATH"] = cls._orig_env
        else:
            os.environ.pop("OMNICHART_DB_PATH", None)
        if os.path.exists(cls.tmp_db):
            try:
                os.remove(cls.tmp_db)
            except OSError:
                pass

    def test_default_workspace_config(self):
        ws = get_workspaces()
        self.assertGreaterEqual(len(ws), 1)
        active = [w for w in ws if w["isActive"]][0]
        self.assertEqual(active["panes"][0]["symbol"], "BTCUSDT")
        self.assertEqual(active["panes"][0]["interval"], "1W")
        enabled_types = [ind["type"] for ind in active["panes"][0]["indicators"] if ind.get("enabled")]
        self.assertIn("GAUSSIAN", enabled_types)
        self.assertIn("MACD", enabled_types)
        self.assertIn("STOCH_RSI", enabled_types)
        self.assertNotIn("EMA", enabled_types)

    def test_workspace_crud_and_rename(self):
        saved = save_workspace({
            "name": "Test Session Custom",
            "layout": "1x2",
            "syncCrosshair": True,
            "syncSymbol": True,
            "syncTimeframe": False,
            "panes": DEFAULT_PANES,
            "isActive": False
        })
        ws_id = saved["id"]
        self.assertIsNotNone(ws_id)

        # Rename
        renamed = save_workspace({
            "id": ws_id,
            "name": "Test Session Renamed",
            "layout": "1x2",
            "isActive": False
        })
        self.assertEqual(renamed["id"], ws_id)
        self.assertEqual(renamed["name"], "Test Session Renamed")

        # Delete
        deleted = delete_workspace(ws_id)
        self.assertTrue(deleted)

    def test_intervals_aggregation(self):
        res_45m = get_klines("BTCUSDT", "45m", limit=3)
        self.assertEqual(res_45m.get("symbol"), "BTCUSDT")
        self.assertGreater(len(res_45m.get("candles", [])), 0)

        res_3h = get_klines("BTCUSDT", "3h", limit=3)
        self.assertEqual(res_3h.get("symbol"), "BTCUSDT")
        self.assertGreater(len(res_3h.get("candles", [])), 0)

if __name__ == "__main__":
    unittest.main()
