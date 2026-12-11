import unittest

from tools.update_official_draws import parse_dlt_item, parse_money, parse_ssq_item


class OfficialDrawParsingTests(unittest.TestCase):
    def test_parse_money(self):
        self.assertEqual(parse_money("5,000,000"), 5000000)
        self.assertEqual(parse_money("¥12,345元"), 12345)
        self.assertIsNone(parse_money("*"))
        self.assertIsNone(parse_money(None))

    def test_parse_ssq_official_item(self):
        draw = parse_ssq_item({
            "code": "2026123",
            "date": "2026-12-10(四)",
            "red": "01,02,03,04,05,06",
            "blue": "07",
            "prizegrades": [
                {"type": "1", "typenum": "2", "typemoney": "5,000,000"},
                {"type": "2", "typenum": "10", "typemoney": "200,000"},
            ],
        })
        self.assertEqual(draw["lottery"], "ssq")
        self.assertEqual(draw["front"], [1, 2, 3, 4, 5, 6])
        self.assertEqual(draw["back"], [7])
        self.assertEqual(draw["prizes"][0]["amount"], 5000000)
        self.assertEqual(draw["prizes"][1]["winners"], 10)

    def test_parse_dlt_official_item(self):
        draw = parse_dlt_item({
            "lotteryDrawNum": "26123",
            "lotteryDrawTime": "2026-12-10",
            "lotteryUnsortDrawresult": "01 02 03 04 05 06 07",
            "prizeLevelList": [
                {"prizeLevel": "一等奖", "stakeCount": "1", "stakeAmountFormat": "5000000"},
                {"prizeLevel": "二等奖", "stakeCount": "8", "stakeAmount": "200000"},
            ],
        })
        self.assertEqual(draw["lottery"], "dlt")
        self.assertEqual(draw["front"], [1, 2, 3, 4, 5])
        self.assertEqual(draw["back"], [6, 7])
        self.assertEqual(draw["prizes"][0]["label"], "一等奖")
        self.assertEqual(draw["prizes"][1]["amount"], 200000)

    def test_invalid_official_numbers_are_rejected(self):
        with self.assertRaises(ValueError):
            parse_ssq_item({
                "code": "2026123", "red": "01,01,03,04,05,06", "blue": "07",
                "prizegrades": [],
            })


if __name__ == "__main__":
    unittest.main()
