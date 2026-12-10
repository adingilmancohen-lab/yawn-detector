// Wiring test for the Yawn Detector relay (Arduino Uno).
// Open Tools > Serial Monitor, set it to 115200 baud, type a letter, press Enter.
//
//   r  toggle the relay (bubble machine) on/off
//   k  keep clicking the relay on/off every second (type k again to stop)
//
// The small "L" light on the Arduino board copies the relay pin. If "L" turns on
// but the relay doesn't click, the problem is the relay wiring, not the Arduino.

#define RELAY_PIN  7
#define BOARD_LED  13

bool relayOn = false;
bool clicking = false;
unsigned long lastClick = 0;

void setRelay(bool on) {
  relayOn = on;
  digitalWrite(RELAY_PIN, on ? HIGH : LOW);   // this relay module turns on with HIGH
  digitalWrite(BOARD_LED, on ? HIGH : LOW);
  Serial.println(on ? F("Relay ON  (should click, bubbles run)") : F("Relay OFF"));
}

void setup() {
  pinMode(RELAY_PIN, OUTPUT);
  pinMode(BOARD_LED, OUTPUT);
  Serial.begin(115200);
  setRelay(false);
  Serial.println(F("Test ready. Commands: r k"));
}

void loop() {
  if (Serial.available()) {
    char c = Serial.read();
    switch (c) {
      case 'r': clicking = false; setRelay(!relayOn); break;
      case 'k': clicking = !clicking;
                Serial.println(clicking ? F("Clicking every second...") : F("Clicking stopped"));
                if (!clicking) setRelay(false);
                break;
    }
  }

  if (clicking && millis() - lastClick > 1000) {
    lastClick = millis();
    setRelay(!relayOn);
  }
}
