import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))
from backend.market_data import get_orderbook_walls, _analyze_orderbook

class TestOrderbookAndAlerts(unittest.TestCase):
    def test_analyze_orderbook_walls(self):
        # Create a mock 100-level orderbook with an obvious whale wall
        bids = [[round(100.0 - i * 0.1, 4), 1.0] for i in range(50)]
        asks = [[round(100.1 + i * 0.1, 4), 1.0] for i in range(50)]
        
        # Insert whale bid at 98.0
        bids[20] = [98.0, 50.0]
        # Insert whale ask at 102.0
        asks[19] = [102.0, 60.0]
        
        result = _analyze_orderbook("BTCUSDT", bids, asks, source="TEST")
        self.assertIn("bidWalls", result)
        self.assertIn("askWalls", result)
        self.assertIn("imbalance", result)
        self.assertIn("bestBid", result)
        self.assertIn("bestAsk", result)
        self.assertEqual(result["bestBid"], 100.0)
        self.assertEqual(result["bestAsk"], 100.1)
        self.assertAlmostEqual(result["spread"], 0.1, places=3)
        
        # Check walls detection
        bid_wall_prices = [w["price"] for w in result["bidWalls"]]
        ask_wall_prices = [w["price"] for w in result["askWalls"]]
        self.assertIn(98.0, bid_wall_prices)
        self.assertIn(102.0, ask_wall_prices)
        
        # Check returned levels
        self.assertEqual(len(result["bids"]), 50)
        self.assertEqual(len(result["asks"]), 50)

    def test_get_orderbook_walls_live_or_fallback(self):
        # Fetch for BTCUSDT (will hit Binance/Bybit or fallback to synthetic)
        data = get_orderbook_walls("BTCUSDT")
        self.assertIn("bids", data)
        self.assertIn("asks", data)
        self.assertIn("bidWalls", data)
        self.assertIn("askWalls", data)
        self.assertIn("imbalance", data)
        self.assertGreater(len(data["bids"]), 10)
        self.assertGreater(len(data["asks"]), 10)
        self.assertGreater(data["bestAsk"], data["bestBid"])

    def test_non_crypto_orderbook_fallback(self):
        # Non crypto like AAPL will use synthetic orderbook
        data = get_orderbook_walls("AAPL")
        self.assertIn("bids", data)
        self.assertIn("asks", data)
        self.assertGreaterEqual(len(data["bids"]), 50)
        self.assertGreaterEqual(len(data["asks"]), 50)
        self.assertGreater(data["bestAsk"], data["bestBid"])

if __name__ == '__main__':
    unittest.main()
