# OpenFACT | Workstation and tabletop factory

[Order Check on OpenFACT Core](https://openfact.co.uk/order-check/) is the read-only option for the same sample job sheets. Try 14284 in both. Here the workstation records operator actions. Core checks the current CSV row without starting a job. The button tutorial has separate firmware and pin assignments.

Open [index.html](index.html) locally or [try the workstation](https://openfact.co.uk/workstation/). Identify a job by tag or barcode, see instructions at the selected bench and time work, pauses and problems.

See the [workstation guide](Workstation/README.md) for USB inputs, CAD, tests and both browser builds, and for [connecting it to a server](Workstation/README.md#connect-to-a-server). The [tabletop factory](https://openfact.co.uk/connected-factory/) adds the clipboard dock and box station.

## Earlier exercise | Station arrivals

The rest of this guide covers [beginner.html](beginner.html). Its switches select stations. Use the workstation guide above for the new switch meanings.

Try the same three jobs with a browser, a Pico 2 or a NanoC6. A scan records arrival at a station. Packing is the final arrival, not proof of dispatch. This is a bench demonstration. It cannot control machinery.

## Run locally

From this directory run `python3 -m http.server 47831 --bind 127.0.0.1` and open http://127.0.0.1:47831/beginner.html in desktop Chrome or Edge. Stop with Ctrl+C. No cloud account or SmartFACT installation is required.

In Simulator, select JOB-101. Try Assembly first, then Cutting twice. Only one arrival should be recorded. Repeat at Assembly and Packing, export CSV and check for three rows plus the header. Try a second job. Reset demo only clears the simulator.

## Build 1 | Three buttons on a Pico 2

[Try the ten-job 3D console, print the job cards and build the Pico 2 version](Pico/README.md).

Use a Pico 2, data USB cable, breadboard, jumper leads and three normally open momentary buttons. Fit headers if required. For a minimal test, briefly bridge one specified GPIO to ground with a jumper. Disconnect power before wiring. Do not connect the inputs to VBUS or VSYS.

| Station | GPIO | Pico 2 physical pin | Other side |
| --- | --- | --- | --- |
| Cutting | GP15 | 20 | GND (18) |
| Assembly | GP14 | 19 | GND (18) |
| Packing | GP13 | 17 | GND (18) |

Use [Pico 2 MicroPython](https://micropython.org/download/RPI_PICO2/). Back up any existing board files before installing firmware or replacing main.py. Save Pico/main.py as main.py on the board, close the serial editor and reconnect power. In Pico 2 mode select a job, click Connect USB and choose the Pico. Press and release each button separately. The script uses pull-ups and debounces presses. USB messages are STEP:0, STEP:1 and STEP:2. A missed press while disconnected will not be replayed.

## Build 2 | One portable RFID station

Use a [NanoC6](https://docs.m5stack.com/en/core/M5NanoC6), [Unit RFID2 U031-B](https://docs.m5stack.com/en/unit/rfid2), Grove cable, USB data cable and a spare NFC-A test tag. With power off, connect the Grove ports (G2 SDA, G1 SCL, address 0x28). This example does not use the UHF unit.

Open Reader/Reader.ino with Arduino IDE and the Espressif ESP32 board package. Select ESP32C6 Dev Module with USB CDC On Boot enabled and hardware CDC. Install M5Unit-RFID with dependencies including M5Unit-NFC, M5UnitUnified, M5Utility and M5HAL. See the [manufacturer's detection example](https://github.com/m5stack/M5Unit-RFID/tree/main/examples/UnitUnified/NFCA/Detect). Compile before uploading. Back up existing firmware where needed. Close Serial Monitor, select RFID and connect. Present one tag at Cutting, remove for at least a second, change location to Assembly and present again. Repeat at Packing. The same tag should retain its job number. The location selector represents moving one reader. Three simultaneous readers are future work.

## Data and testing

Use one browser tab. The three modes have separate localStorage histories for this browser and origin. The RFID map contains raw test tag IDs. Use dedicated test tags only. IDs are identifiers, never authentication. Clearing site data removes all modes and mappings. CSV exports all accepted arrivals in chronological order with UTC timestamps and no tag IDs. The screen shows the latest 50. Export before clearing data. No hardware mode reset or tag reassignment yet.

Run `node test.js` for routing and parser checks. The browser has also been exercised with mock serial data. Neither board has been bench-tested here and the Arduino sketch still needs compilation. No production API, Wi-Fi, durable offline queue or machine interlock is included.

## Publication

Local working files. Before public release, choose a software licence and confirm branding rights. Publish any original hardware designs with source files, bill of materials and an appropriate hardware licence. Link to third-party designs under their existing licences.

## Multi-bay clipboard dock

See [Dock](https://github.com/smart-fact/openfact-clipboard-dock) for the separate three- or five-bay experiment with M5Paper and Raspberry Pi OS displays.

## Release status

Local development material. No open licence has been assigned yet. [OpenFACT project guide](https://openfact.co.uk/)
