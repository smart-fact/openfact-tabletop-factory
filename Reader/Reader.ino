#include <Wire.h>
#include <M5UnitUnified.h>
#include <M5UnitUnifiedNFC.h>
#include <M5UnitUnifiedRFID.h>
#include <vector>

m5::unit::UnitUnified units;
m5::unit::UnitRFID2 rfid;
m5::nfc::NFCLayerA layer{rfid};
bool ready = false;
bool held = false;
unsigned long lastSeen = 0;

void setup() {
  Serial.begin(115200);
  ready = Wire.begin(2, 1, 100000) && units.add(rfid, Wire) && units.begin();
}

void loop() {
  if (!ready) {
    Serial.println("ERROR:Check RFID2 cable and restart NanoC6");
    delay(1500);
    return;
  }
  units.update();
  std::vector<m5::nfc::a::PICC> tags;
  if (layer.detect(tags)) {
    if (tags.size() == 1 && layer.identify(tags.front())) {
      lastSeen = millis();
      if (!held) Serial.printf("TAG:%s\n", tags.front().uidAsString().c_str());
      held = true;
    } else if (tags.size() > 1) {
      Serial.println("ERROR:Present only one card");
    }
    layer.deactivate();
  } else if (millis() - lastSeen > 800) {
    held = false;
  }
  delay(100);
}
