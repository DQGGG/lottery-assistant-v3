import unittest

from tools.update_official_draws import parse_dlt_item, parse_dlt_text_line, parse_money, parse_ssq_item, parse_ssq_text_line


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


    def test_parse_17500_ssq_text_with_prize_tiers_and_attribution(self):
        line = (
            "2026142 2026-12-10 01 03 05 15 21 22 08 "
            "03 21 15 22 01 05 400318746 1236129561 "
            "4 9162729 85 244866 1726 3000 79372 200 "
            "1448175 10 15473491 5 0 5"
        )
        draw = parse_ssq_text_line(line)
        self.assertEqual(draw["issue"], "2026142")
        self.assertEqual(draw["front"], [1, 3, 5, 15, 21, 22])
        self.assertEqual(draw["back"], [8])
        self.assertEqual(draw["prizes"][0], {"level": 1, "amount": 9162729, "winners": 4})
        self.assertEqual(draw["prizes"][1], {"level": 2, "amount": 244866, "winners": 85})
        self.assertEqual(draw["source"], "乐彩网第三方数据")
        self.assertIn("17500.cn", draw["sourceUrl"])


    def test_parse_17500_dlt_text_with_seven_prize_tiers_and_attribution(self):
        line = (
            "26141 2026-12-09 01 02 06 18 34 08 11 02 18 06 34 01 11 08 "
            "303738364 782482026 1 10000000 105 143437 769 5000 "
            "13473 300 50069 150 667282 15 7550794 5 0 0 0 0 0 0 33 114750 0 0 0 0 0"
        )
        draw = parse_dlt_text_line(line)
        self.assertEqual(draw["issue"], "26141")
        self.assertEqual(draw["front"], [1, 2, 6, 18, 34])
        self.assertEqual(draw["back"], [8, 11])
        self.assertEqual(len(draw["prizes"]), 7)
        self.assertEqual(draw["prizes"][0], {"label": "一等奖", "amount": 10000000, "winners": 1})
        self.assertEqual(draw["prizes"][6], {"label": "七等奖", "amount": 5, "winners": 7550794})
        self.assertEqual(draw["source"], "乐彩网第三方数据")
        self.assertIn("dlt_asc.txt", draw["sourceUrl"])

    def test_ssq_legacy_missing_prize_stats_are_null_not_zero(self):
        line = "2003001 2003-02-23 10 11 12 13 26 28 11 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0"
        draw = parse_ssq_text_line(line)
        self.assertTrue(all(item["amount"] is None and item["winners"] is None for item in draw["prizes"]))

    def test_parse_legacy_dlt_text_keeps_nine_prize_tiers_before_issue_26014(self):
        line = (
            "26013 2026-01-31 03 05 06 23 26 01 04 05 26 23 06 03 01 04 "
            "350779828 782886373 10 6149358 409 26110 1185 10000 1635 3000 "
            "39581 300 32863 200 117292 100 1090299 15 10225722 5 "
            "0 0 94 20888 0 0 0 0 0"
        )
        draw = parse_dlt_text_line(line)
        self.assertEqual(len(draw["prizes"]), 9)
        self.assertEqual(draw["prizes"][2], {"label": "三等奖", "amount": 10000, "winners": 1185})
        self.assertEqual(draw["prizes"][8], {"label": "九等奖", "amount": 5, "winners": 10225722})

if __name__ == "__main__":
    unittest.main()
