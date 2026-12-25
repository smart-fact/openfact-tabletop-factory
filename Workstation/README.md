# OpenFACT Workstation

Open the repository's `index.html` for a self-contained simulation. No account or hardware is required. The [connected trial](https://openfact.co.uk/connected-factory/) uses the same rules with a virtual dock and scale.

## A cutting bench

Select CUT-01 and an operator. Present sample tag 14283 to see an inspection hold. Try 14284 for eight kits. Compare the display with the [FactorySpec sheets](https://openfact.co.uk/paperwork/). The kit quantities and cut lengths are built-in examples. There is no live FactorySpec connection.

Green starts work. Yellow pauses. Red records an issue until the operator resolves it on screen. Green resumes. During work, green requests finish. Confirm on screen or cancel to keep working. The station and operator stay fixed while work is active, paused or blocked by a problem.

To play the next bench, choose ASM-02 and identify the job again. Repeat at PACK-01. A missing step blocks a start. In the connected demo tote 014 starts with 14 of 16 brackets and tote 015 with 10 of 12. Each bracket weighs 80 g in the simulation. REVIEW means the count agrees after the reported operations. Verify the contents independently.

## Optional USB inputs

Run `python3 -m http.server 47831 --bind 127.0.0.1` at the repository root. Open http://127.0.0.1:47831/ in desktop Chrome or Edge. The host computer runs the application and provides the display. The connected demo uses simulated devices only.

* Focus the job field and scan a keyboard-mode barcode followed by Enter. Accepted examples are 14284, JOB-14284 and JOB 14284.
* With power off, wire normally open switches from GP15 (pin 20), GP14 (19) and GP13 (17) to common GND (18) on a Pico 2. Use the [MicroPython script](../Pico/main.py). STEP:0 reports a problem, STEP:1 pauses and STEP:2 is green. The earlier tutorial uses different labels.
* Use [Reader.ino](../Reader/Reader.ino) with a NanoC6 and RFID 2 on Grove (SDA 2, SCL 1). See the repository README for Arduino dependencies. Connect USB hardware opens separate serial connections at 115200 baud. Select a sample job under pairing and present a spare tag. The reader reports TAG followed by a colon and hexadecimal UID. Remove the tag between reads.

Use test data only. Pairings stay in memory through Reset and clear when the tab reloads. Reset clears the job history. Export CSV for timing or JSONL for all events before leaving. The clocks use the host clock, including time away from the tab. Operators are sample labels. There is no authentication, machine control, durable storage or synchronisation between benches.

## Rebuild

Run from this repository root with Node 20+, npm and Python 3.9+. For the connected build, extract openfact-clipboard-dock and openfact-box-station alongside this repository or point OPENFACT_REPOS to their parent.

```sh
node Workstation/test.cjs
cd Workstation/app
npm install --no-save three@0.180.0 esbuild@0.25.10
python3 build.py
cp dist/index.html ../../index.html
python3 build.py --line
```

Publish dist/index.html as workstation.html and dist/factory.html as factory.html. Both embed their models and the Three.js licence. Keep app/terminal.cjs identical to workstation.cjs in OpenFACT Core.

The concept in cad/models includes STEP and GLB. To regenerate use Python with CadQuery and trimesh to run cad/source/model.py. Run cad/source/studio.py with the Blender bpy module and arguments `1920 terminal` to render. The case, ports and four-colour e-paper are visual proposals. Mechanical fit, power, physical USB devices, reader firmware and display drivers remain unverified.
