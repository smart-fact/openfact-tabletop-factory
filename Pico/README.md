# Build a tabletop factory with a Raspberry Pi Pico 2

[Read the feature](article/feature.md) · [Print the cards and test sheet](article/cards.html) · [View the console concept](cad/renders/pico-console.png)

The breadboard is the reader build. The 3D console shows a possible enclosure. Its switch bodies, wiring space, USB clearance and fixings have yet to be checked against real parts. No printing is required.

## Parts for one bench

The figures are rounded UK planning allowances for buying small packs, including spares. Replace them with receipts before quoting a build cost. Reuse a computer, three trays, a printer and paper. Delivery is extra.

| Item | Quantity needed | Allowance |
| --- | --- | ---: |
| [Pico 2 with headers](https://thepihut.com/products/raspberry-pi-pico-2) | 1, non-wireless | £7 |
| Micro-USB data lead matching the host | 1 | £4 |
| Full-size solderless breadboard | 1 | £5 |
| Breadboard-compatible normally open momentary switches | 3 | £3 |
| Male-to-male jumper wires | 7, including the ground rail link | £3 |
| **Budget** | | **£22** |

## Wire the switches

![Three switches wired to a common ground](article/wiring.svg)

Disconnect USB. Fit the board across the centre gap with its USB socket pointing away from you. On the left header, count up from the bottom. Check the [official pinout](https://pip-assets.raspberrypi.com/categories/1005-raspberry-pi-pico-2/documents/RP-008301-DS-1-Pico-2-Pinout.pdf).

| Physical pin | Signal | Connection | Serial line |
| --- | --- | --- | --- |
| 20, bottom left | GP15 | Red, Cutting | `STEP:0` |
| 19 | GP14 | Yellow, Assembly | `STEP:1` |
| 18 | GND | Common return rail | |
| 17 | GP13 | Green, Packing | `STEP:2` |

Place each switch across the trench clear of the board. Use a pair of contacts that only have continuity when pressed. On four-legged switches two legs can be permanently linked. Wire one contact to its GPIO and the other to the same continuous strip of the ground rail. Link that strip to pin 18. Leave VBUS, VSYS and the positive rail unused. Internal pull-ups keep released inputs high.

## Install and run

1. Back up existing files. Download the stable [Pico 2 MicroPython UF2](https://micropython.org/download/RPI_PICO2/). Hold BOOTSEL while plugging the board into the host, then release it. Copy the UF2 to the removable drive and wait for the board to restart.
2. In Thonny select the MicroPython interpreter for Raspberry Pi Pico. Open [main.py](main.py) and save it on the device as `main.py`. Record the firmware banner. Close Thonny to release the port. Unplug and reconnect with all switches released.
3. If you have the standalone article download, serve its directory with `python3 -m http.server 47831 --bind 127.0.0.1` and open [the console](http://127.0.0.1:47831/OpenFACT-Pico.html) in desktop Chrome or Edge. For the repository build use the commands below. The simulator also opens offline by double-clicking the HTML.
4. Select **Connect Pico via USB**, choose the board and verify the USB indicator. Select the correct job on screen before each press. Press and release one switch at a time. Holding a switch should give one event. Release all switches after an overlap.
5. Export CSV before closing or reloading. Simulator and USB histories are separate, local and temporary. After a disconnect, export or return to the simulator and reconnect in the same tab. Check the last confirmed arrival. The board has no offline queue. If the port is missing, check the data lead, close serial monitors and try another USB socket.

## Build from source

From the repository root with Python 3 and Node.js with npm installed, run

```sh
npm install --prefix Pico/bench --no-save three@0.180.0 esbuild@0.25.10
python3 Pico/bench/build.py
python3 -m http.server 47831 --bind 127.0.0.1 --directory Pico/bench/dist
```

Open [the local build](http://127.0.0.1:47831/). The GLB and scripts are embedded in one file. The plain root dashboard remains available separately with three jobs. Run `node test.js` and `python3 Pico/tests/test_buttons.py` from the root for routing and simulated pin tests.

For Wokwi, start a Pico 2 MicroPython project and replace `diagram.json` and `main.py` with the two files here. Inspect serial output in the simulator. This diagram has been checked against the pin map, but a complete Wokwi run is still pending. Wokwi does not directly feed this page's USB input.

## CAD provenance

The [STEP assembly](cad/models/pico-console.step) and [browser model](cad/models/pico-console.glb) incorporate the [Raspberry Pi Pico 2 STEP model](https://pip-assets.raspberrypi.com/categories/1005-raspberry-pi-pico-2/documents/RP-009061-CA-2-Pico%202%20-%203D%20STEP.zip). Retain the [manufacturer's notice](cad/LICENSE.txt). It covers the supplied board model. To regenerate, extract `rpi_pico2.step` into `Pico/cad/work/` and run `python3 Pico/cad/source/model.py` with CadQuery and trimesh, then `python3 Pico/cad/source/studio.py 2200 pico-console` with Blender's bpy 4.3 and the macOS Arial font paths adjusted for your machine. The material colours are illustrative.
