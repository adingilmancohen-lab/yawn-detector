// Wiring test for the Yawn Detector hardware (Arduino Uno).
// Open Tools > Serial Monitor, set it to 115200 baud, type a letter, press Enter.
//
//   r  toggle the relay (bubble machine) on/off
//   k  keep clicking the relay on/off every second (type k again to stop)
//   w  all lights white      R  red      g  green      b  blue
//   o  all lights off
//   c  chase: lights each LED one at a time, in order (finds a broken spot)
//   +  brighter      -  dimmer
//
// The small "L" light on the Arduino board copies the relay pin. If "L" turns on
// but the relay doesn't click, the problem is the relay wiring, not the Arduino.

#include <FastLED.h>

#define LED_PIN    6
#define RELAY_PIN  7
#define BOARD_LED  13
#define NUM_LEDS   64

CRGB leds[NUM_LEDS];
bool relayOn = false;
bool clicking = false;
uint8_t brightness = 40;          // low and safe to start
unsigned long lastClick = 0;

void setRelay(bool on) {
  relayOn = on;
  digitalWrite(RELAY_PIN, on ? HIGH : LOW);   // this relay module turns on with HIGH
  digitalWrite(BOARD_LED, on ? HIGH : LOW);
  Serial.println(on ? F("Relay ON  (should click, bubbles run)") : F("Relay OFF"));
}

void fillAll(CRGB color, const __FlashStringHelper *name) {
  fill_solid(leds, NUM_LEDS, color);
  FastLED.show();
  Serial.print(F("Lights: ")); Serial.println(name);
}

void chase() {
  Serial.println(F("Chase: watch for where it stops. The number printed is the LED that should be lit."));
  for (int i = 0; i < NUM_LEDS; i++) {
    FastLED.clear();
    leds[i] = CRGB::White;
    FastLED.show();
    Serial.print(i); Serial.print(' ');
    if (i % 8 == 7) Serial.println();
    delay(120);
  }
  FastLED.clear();
  FastLED.show();
  Serial.println(F("Chase done."));
}

void setup() {
  pinMode(RELAY_PIN, OUTPUT);
  pinMode(BOARD_LED, OUTPUT);
  Serial.begin(115200);
  FastLED.addLeds<WS2812B, LED_PIN, GRB>(leds, NUM_LEDS);
  FastLED.setMaxPowerInVoltsAndMilliamps(5, 1800);
  FastLED.setBrightness(brightness);
  setRelay(false);
  fillAll(CRGB::Black, F("off"));
  Serial.println(F("Test ready. Commands: r k w R g b o c + -"));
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
      case 'w': fillAll(CRGB::White, F("white")); break;
      case 'R': fillAll(CRGB::Red,   F("red"));   break;
      case 'g': fillAll(CRGB::Green, F("green")); break;
      case 'b': fillAll(CRGB::Blue,  F("blue"));  break;
      case 'o': fillAll(CRGB::Black, F("off"));   break;
      case 'c': chase(); break;
      case '+': brightness = min(255, brightness + 20); FastLED.setBrightness(brightness); FastLED.show();
                Serial.print(F("Brightness ")); Serial.println(brightness); break;
      case '-': brightness = max(5, brightness - 20); FastLED.setBrightness(brightness); FastLED.show();
                Serial.print(F("Brightness ")); Serial.println(brightness); break;
    }
  }

  if (clicking && millis() - lastClick > 1000) {
    lastClick = millis();
    setRelay(!relayOn);
  }
}
