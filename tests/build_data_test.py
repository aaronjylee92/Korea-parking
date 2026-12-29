import sys
import unittest

sys.path.insert(0, "scripts")
from build_data import build_lots  # noqa: E402


def row(name, address, at=("", ""), **extra):
    base = {"prkplceNm": name, "lnmadr": address, "rdnmadr": "", "prkcmprt": "10", "prkplceSe": "공영", "prkplceType": "노외",
            "parkingchrgeInfo": "유료", "basicTime": "30", "basicCharge": "700", "addUnitTime": "15", "addUnitCharge": "350", "dayCmmtkt": "8000",
            "weekdayOperOpenHhmm": "00:00", "weekdayOperColseHhmm": "23:59", "satOperOperOpenHhmm": "00:00", "satOperCloseHhmm": "23:59",
            "holidayOperOpenHhmm": "00:00", "holidayCloseOpenHhmm": "23:59", "latitude": at[0], "longitude": at[1]}
    return {**base, **extra}


class BuildLots(unittest.TestCase):
    def test_shared_point_with_different_addresses_is_dropped(self):
        a, b = ("35.1", "126.8"), ("35.2", "126.9")
        lots, _ = build_lots([row("a", "x 1", a), row("b", "x 2", a), row("c", "x 3", b), row("c", "x 3", b)], [])
        self.assertEqual([l["name"] for l in lots], ["c"])

    def test_unclear_rates_are_left_out(self):
        rows = [row("a", "x 1", ("35.1", "126.8"), addUnitCharge="200+400"), row("b", "x 2", ("35.2", "126.8"), prkplceSe="민영"), row("c", "x 3", ("35.3", "126.8"))]
        self.assertEqual(["fee" in l for l in build_lots(rows, [])[0]], [False, False, True])

    def test_copied_addresses_are_not_offered(self):
        street = {"prkplceType": "노상"}
        _, unplaced = build_lots([row("a", "x 1", **street), row("b", "x 1", **street), row("c", "x 2 일대", **street), row("d", "x 3")], [])
        self.assertEqual([(l["name"], l["address"]) for l in unplaced], [("c", "x 2")])

    def test_same_lot_from_both_sources_appears_once(self):
        sensor = [{"name": "서구청 주차장", "at": [35.1005, 126.8]}, {"name": "상무역 주차장", "at": [35.1005, 126.8]}]
        lots, _ = build_lots([row("서구청주차장", "x 1", ("35.1", "126.8"))], sensor)
        self.assertEqual(len(lots), 2)


unittest.main()
