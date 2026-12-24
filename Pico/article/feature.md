# Can three buttons catch a missed operation?

*Build a tabletop production line with a Raspberry Pi Pico 2, three switches and a browser. Then try to sneak a job past Assembly.*

Put three trays on a table and label them Cutting, Assembly and Packing. Give a friend a job card. Ask them to take it through the line, pressing the matching button each time the card arrives. Now quietly remove the middle tray.

The green button still works. The interesting question is what happens to the record.

## Try the shortcut

Open the OpenFACT console and leave JOB-101 selected. Press red for Cutting, then green for Packing. The display should say **Press Assembly first**. The counter stays at **1 / 3**. Look at the history and you can see both attempts. Export the CSV and you will find only Cutting.

Put the tray back. Move the card to Assembly and press yellow, then take it to Packing and press green. The history now tells the story of four presses. The CSV contains three arrivals. Keeping those two accounts separate lets us investigate a mistake without inventing a visit to a station.

You can try the whole exercise in the browser before ordering a single component. The model rotates, its buttons respond to clicks and the station list offers the same controls from the keyboard.

## Bring the trays to life

Use a Pico 2 with headers, a breadboard, three normally open switches, jumper leads and a Micro-USB data cable. Allow roughly £22 if buying everything new, excluding delivery and the host computer. The [build guide](../README.md) includes the parts budget and installation steps.

With USB disconnected, link pin 18 to the breadboard ground rail. Connect each switch between that rail and its own input. Cutting uses GP15 (pin 20), Assembly uses GP14 (pin 19) and Packing uses GP13 (pin 17). The labels on the [print sheet](cards.html) give both numbering systems. A switch that reads as permanently pressed often has both wires on the same internal contact.

Install MicroPython and save [the program](../main.py) as `main.py` on the board. Close the editor, reconnect the Pico and select **Connect Pico via USB** in the locally served console. The on-screen buttons are disabled in USB mode. Try the shortcut again with the physical switches.

## What does the Pico know?

Very little, by design. Its internal pull-ups hold the inputs high. A switch connects one input to ground. The program compares two readings 30 milliseconds apart and waits for a stable release before accepting another press. Hold red while connecting power and the program waits for you to let go. Two buttons detected together produce a warning.

The Pico sends a short line such as `STEP:1` for Assembly. It has no idea which job you are carrying. The browser supplies the job number, looks up its last accepted arrival and checks the next station. It timestamps accepted arrivals using the host clock in UTC.

That division gives us a second experiment. Take JOB-102 to Cutting, leave it there and select JOB-103 on screen. Now move JOB-102 to Assembly and press yellow. The browser asks for Cutting because JOB-103 has never been there. What if both jobs had already visited Cutting? The wrong job could advance without a warning.

## Run ten jobs

Cut out the ten cards. Start with a clean USB session and work through the challenges on the second sheet. Ask a second person to tally physical presses and mark where the cards actually went. Export before closing the page. For ten correctly completed routes, expect 30 data rows, three per job in order. Check the individual IDs as well as the total.

Try unplugging the cable between stations. A card can keep moving while the console is disconnected. Reconnect, compare the last recorded arrival with the tray and reconcile any gap before continuing. A timestamp tells you when the browser received a report. It cannot measure how long someone spent cutting a part.

The little line can catch a gap in a sequence of reports. It cannot tell whether a bracket was cut, inspected or dispatched. That makes it useful for teaching and unsuitable as a safety interlock.

The next experiment swaps the two pieces of information around. Fix an RFID reader at a known station and let the card identify the job. Repeat the mix-up with two cards and see which mistakes are still possible.
