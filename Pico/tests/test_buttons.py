"""Run the actual main.py against a finite stream of synthetic switch readings."""
import io
import json
import runpy
import sys
import time
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]


class EndOfSamples(Exception):
    pass


def run(samples):
    readings = iter(samples)
    pins = []

    class Pin:
        IN, PULL_UP = 0, 1

        def __init__(self, number, mode, pull):
            assert (mode, pull) == (Pin.IN, Pin.PULL_UP)
            pins.append(number)
            self.number = number

        def value(self):
            if self.number == 15:
                try:
                    Pin.low = next(readings)
                except StopIteration:
                    raise EndOfSamples
            return self.number not in Pin.low

    def wait(ms):
        assert ms == 30

    output = io.StringIO()
    with patch.dict(sys.modules, machine=SimpleNamespace(Pin=Pin)), patch.object(
        time, 'sleep_ms', wait, create=True
    ), redirect_stdout(output):
        try:
            runpy.run_path(str(ROOT / 'main.py'))
        except EndOfSamples:
            pass
    assert pins == [15, 14, 13]
    return output.getvalue().splitlines()


class Buttons(unittest.TestCase):
    def test_ten_jobs(self):
        samples = [(), ()]
        for pin in [15, 14, 13] * 10:
            samples.extend([(pin,)] * 6 + [(), ()])
        self.assertEqual(run(samples), ['STEP:0', 'STEP:1', 'STEP:2'] * 10)

    def test_boot_held_bounce_and_overlap(self):
        self.assertEqual(run([(15,), (15,), (), (), (14,), (), (13, 14),
                              (13, 14), (14,), (14,), (), (), (15,), (15,)]),
                         ['ERROR:Press one button at a time', 'STEP:0'])

    def test_wiring(self):
        diagram = json.loads((ROOT / 'diagram.json').read_text())
        links = {a:b for a, b, *_ in diagram['connections']}
        for i, station in enumerate(['Cutting', 'Assembly', 'Packing']):
            part = next(p for p in diagram['parts'] if p.get('attrs', {}).get('label') == station)
            self.assertEqual(links[part['id'] + ':1.r'], 'pico:GP' + str(15-i))
            self.assertEqual(links[part['id'] + ':2.r'], 'pico:GND.4')


if __name__ == '__main__':
    unittest.main()
