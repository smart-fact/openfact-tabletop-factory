"""Pico 2 bench tracker. Each normally open switch connects one GPIO to GND."""
from machine import Pin
from time import sleep_ms

keys = [Pin(n, Pin.IN, Pin.PULL_UP) for n in (15, 14, 13)]
armed = False
while True:
    down = [i for i, pin in enumerate(keys) if not pin.value()]
    sleep_ms(30)
    if down != [i for i, pin in enumerate(keys) if not pin.value()]:
        continue
    if not down:
        armed = True
    elif armed:
        armed = False
        if len(down) == 1:
            print("STEP:" + str(down[0]))
        else:
            print("ERROR:Press one button at a time")
