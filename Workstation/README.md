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

## Connect to a server

Without a server the page works as described above. Any server that speaks the [OpenFACT station protocol](https://github.com/smart-fact/openfact-core/tree/main/station) can take the place of the sample jobs.

1. Open the page from `https://` or from this computer, and choose **Connect to a server** under it.
2. Enter the server's address and the code that was made there for this station.
3. Compare the fingerprint with the one at the server and approve the station there. The page says when it has been approved.

Then the server decides what the bench shows: the status of a job and its instructions, what is next, and who is signed in. The sample jobs, the sample operators and the route are gone. The buttons, the tag reader and the scanner work as before. **Sign in** shows an address, the same address as a code to scan, and digits to compare. To put a spare tag on a job, enter the job, choose **Put next tag on it** and present the tag. Red asks what is wrong, in your own words. A finish is confirmed on the screen.

**A hold that comes during work** takes over the banner and the top line of the terminal, with the reason first. Nothing is stopped: the clocks go on, and Problem, Pause and Finish work as before. The person decides. When the hold is released, the page says so once and shows RUNNING again.

One tab holds the station. **Disconnect** brings the sample jobs back. The page keeps its key, so the same server needs no new code.

### When the connection goes

- The status says NOT CONFIRMED as soon as the last answer is no longer valid, with what that answer was and its time. It is never shown as READY.
- A hold stays a hold, with NOT CONFIRMED beside it, until the server confirms something else.
- Work under way goes on. It can be paused, resumed and finished. If the page is reloaded or closed, the work is there again with its own ID and times.
- New work starts only when a person chooses **Start without a confirmed status**.
- Signing in and putting a tag on a job wait until the server answers.
- Every event is written to this browser before the page says that it happened, and is sent when the server answers again. The button at the top says how many wait and how many were refused. It opens a list, and a refused event stays there until you clear it.

### Drive it from a test

The page has an object `openfact` with what a person can do. Each call goes the way of the real button, reader or scanner and returns a promise. A refusal is an error with a `code`.

| Call | What it does |
| --- | --- |
| `connect({server, code})`, `disconnect()` | Joins a server, or goes back to one without a code; leaves it |
| `look()` | What the page shows now: `state`, `fingerprint`, `status`, `unsure` (NOT CONFIRMED stands beside a hold), `message`, `note`, `answer`, `confirmed`, `job`, `lines`, `phase`, `work`, `times`, `person`, `offers`, `queue`, and `waiting`, `refused` and `sent` as counts |
| `present({kind, value})` | Presents a `tag`, `barcode` or `typed` code |
| `press('green')`, `press('pause')`, `press('problem')` | The three buttons of the terminal |
| `report(words)` | Says what is wrong, after `press('problem')` |
| `choose(id)` | One of the buttons on the screen that `look().offers` names: `confirm`, `cancel`, `resolve`, `unconfirmed`, `replace`, `keep_tag` |
| `sign_in()`, `sign_out()` | Starts a sign-in and returns its `url` and `check`; signs out |
| `tag(tag, job, replace)` | Puts a tag on a job. `job` is `{kind, value}` |
| `network(false)`, `network(true)` | Pulls this page's network cable, and puts it back |
| `waiting()`, `refused()`, `clear_refused(id)` | The events themselves |

### Tests

`OPENFACT_CORE` is the folder of openfact-core, if it is not beside this repository. Build the page first.

```sh
node Workstation/test-connected.cjs
node Workstation/test-same.cjs
CHROME=/path/to/chrome node Workstation/test-page.cjs
CHROME=/path/to/chrome node ../openfact-core/station/check.cjs --driver "node Workstation/drive.cjs" \
  --leave-out "two bays at once, one held and the other ready"
```

The last one runs the protocol's connection tests on the built page. The case it leaves out needs a station with two bays.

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

Publish dist/index.html as workstation.html and dist/factory.html as factory.html. Both embed their models and the Three.js licence. Keep app/terminal.cjs identical to workstation.cjs in OpenFACT Core, and app/client.cjs to its station/client.cjs. app/connect.cjs, browser.cjs and connection-tests.cjs are the same in the three station repositories. test-same.cjs checks all of them. The connected factory page has no connection to a server.

The concept in cad/models includes STEP and GLB. To regenerate use Python with CadQuery and trimesh to run cad/source/model.py. Run cad/source/studio.py with the Blender bpy module and arguments `1920 terminal` to render. The case, ports and four-colour e-paper are visual proposals. Mechanical fit, power, physical USB devices, reader firmware and display drivers remain unverified.

### Known holds during a loss of connection

A known hold, including cancellation, prevents a new start for the same code until a confirmed response clears it. Changing clipboards or reopening the same station profile does not clear a saved hold. Keep this profile private and intact. A different identifier or a different station may have no local knowledge of that hold. Only use the explicit offline option when permitted by the site's procedures. A station reports work and cannot physically stop equipment.
