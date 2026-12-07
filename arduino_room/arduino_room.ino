// Yawn Detector room hardware (Arduino Uno): 8x8 LED matrix + bubble machine relay
// + two MG995 servos that bulge the surface as the room gets sleepier.
// The detector page sends text lines over USB (115200 baud):
//   A<n>,<n>  awake level, sent twice (e.g. A57,57): 100 = bright white, 0 = soft red.
//             If the two numbers don't match, the message got garbled and is ignored.
//   Y         a yawn: bubbles for 1 s
// Extra commands for testing in the Serial Monitor:
//   B  bubbles only      P0-P9  show a palette      W  back to awake colors

#include <FastLED.h>
#include <PWMServo.h>   // uses a hardware timer, so the servos don't twitch when the matrix updates

#define LED_PIN          6
#define RELAY_PIN        7
#define NUM_LEDS         64
#define MAX_MILLIAMPS    1800   // stays under the 2 A supply (use 1000 if the bubble machine shares it)
#define RELAY_ACTIVE_LOW false  // this relay module switches ON when IN is HIGH
#define SERPENTINE       false  // set true if every other row of the matrix runs backwards
#define BUBBLE_MS        1000   // how long bubbles run per yawn
#define MIN_LEVEL        35     // brightness when fully asleep (soft red); high enough for smooth color steps
#define MAX_LEVEL        120    // brightness when fully awake; white at 120 stays under ~1.7 A
#define SERVO_A_PIN      9      // PWMServo only works on pins 9 and 10 on an Uno; the weaker servo is on 9
#define SERVO_B_PIN      10
#define FLAT_ANGLE       160    // fully awake = flat
#define NEUTRAL_ANGLE    90     // neutral = halfway between flat and bulged
#define BULGED_ANGLE     20     // fully asleep = bulged
#define LEAD_MS          150    // the weaker servo (pin 9) moves this long before the pin 10 one, so they don't bind

CRGB leds[NUM_LEDS];
PWMServo servoA, servoB;

// Your palettes (FastLED already uses the name RGB, so they're stored as CRGB).
const CRGB palettes[10][3] = {
  {{255, 65, 155}, {255, 25, 35},  {255, 155, 20}},   // 0 Red
  {{255, 35, 35},  {255, 135, 0},  {255, 245, 20}},   // 1 Orange
  {{255, 125, 0},  {255, 240, 15}, {150, 255, 20}},   // 2 Yellow
  {{195, 255, 15}, {20, 225, 65},  {0, 220, 200}},    // 3 Green
  {{0, 225, 225},  {30, 85, 255},  {85, 30, 185}},    // 4 Blue
  {{25, 115, 255}, {65, 35, 175},  {170, 40, 235}},   // 5 Indigo
  {{55, 35, 175},  {155, 40, 245}, {255, 75, 165}},   // 6 Violet
  {{155, 45, 25},  {135, 75, 30},  {255, 175, 30}},   // 7 Brown
  {{255, 130, 195},{255, 190, 135},{125, 245, 195}},  // 8 Pastel
  {{0, 130, 125},  {20, 210, 205}, {145, 220, 255}}   // 9 Ocean
};

int8_t palette = -1;          // -1 = awake colors (normal), 0-9 = palette test
float awake = 100, target = 100;
unsigned long bubbleUntil = 0;
char buf[16];
uint8_t len = 0;

void setRelay(bool on) {
  digitalWrite(RELAY_PIN, (on != RELAY_ACTIVE_LOW) ? HIGH : LOW);
}

// Awake colors, "sunset": red (asleep) -> deep orange -> warm amber -> white (awake).
// The four stops are spread evenly, so each third of the slider is its own color.
const CRGB sunset[4] = {
  CRGB(255, 18, 4),     // red
  CRGB(255, 60, 8),     // deep orange
  CRGB(255, 130, 30),   // warm amber
  CRGB(255, 235, 195)   // warm white
};
CRGB awakeColor(float level) {
  float t = constrain(level, 0, 100) / 100.0 * 3;   // 0..3 across the three segments
  uint8_t seg = min((int)t, 2);
  return blend(sunset[seg], sunset[seg + 1], (uint8_t)((t - seg) * 255));
}

// True if s is 1-3 digits and nothing else.
bool isNumber(const char *s) {
  uint8_t n = 0;
  for (; s[n]; n++) if (s[n] < '0' || s[n] > '9') return false;
  return n >= 1 && n <= 3;
}

CRGB paletteColor(uint8_t p, float u) {
  u = constrain(u, 0, 1);
  if (u < 0.5) return blend(palettes[p][0], palettes[p][1], (uint8_t)(u * 2 * 255));
  return blend(palettes[p][1], palettes[p][2], (uint8_t)((u - 0.5) * 2 * 255));
}

void drawPalette(uint8_t p) {
  float t = millis() / 1500.0;
  for (uint8_t i = 0; i < NUM_LEDS; i++) {
    uint8_t y = i / 8, x = i % 8;
    if (SERPENTINE && (y % 2)) x = 7 - x;
    leds[i] = paletteColor(p, x / 7.0 + 0.15 * sin(t + y * 0.6));
  }
}

void handle(char *s) {
  if (s[0] == 'A') {                     // "A57,57": accept only if both copies match
    char *comma = strchr(s, ',');
    if (!comma) return;
    *comma = 0;
    if (!isNumber(s + 1) || !isNumber(comma + 1)) return;
    int a = atoi(s + 1), b = atoi(comma + 1);
    if (a == b && a <= 100) target = a;
    return;                              // sent often; no echo
  }
  if (s[0] != 'P' && s[1] != 0) return;  // other commands are one letter (except P0-P9)
  if (s[0] == 'Y' || s[0] == 'B') bubbleUntil = millis() + BUBBLE_MS;
  else if (s[0] == 'P') palette = constrain(atoi(s + 1), 0, 9);
  else if (s[0] == 'W') palette = -1;
  Serial.print(F("ok: ")); Serial.println(s);
}

// Bulge follows sleepiness: awake 100 = flat, awake 0 = fully bulged.
// The weaker servo (A, pin 9) gets each new angle right away. Servo B (pin 10)
// replays the same moves LEAD_MS later, so A is always slightly ahead and they
// don't fight each other. A short history of A's angles makes the replay possible.
struct Move { unsigned long t; int angle; };
Move history[32];
uint8_t historyHead = 0;

void updateServos() {
  static int lastA = -1, lastB = -1;
  unsigned long now = millis();
  int angle = map((long)(constrain(awake, 0, 100) * 10), 0, 1000, BULGED_ANGLE, FLAT_ANGLE);
  if (angle != lastA) {
    lastA = angle;
    servoA.write(angle);
    historyHead = (historyHead + 1) % 32;
    history[historyHead] = { now, angle };
  }
  // Servo B: the newest of A's angles that is at least LEAD_MS old.
  for (uint8_t i = 0; i < 32; i++) {
    const Move &m = history[(historyHead + 32 - i) % 32];
    if (now - m.t >= LEAD_MS) {
      if (m.angle != lastB) { lastB = m.angle; servoB.write(m.angle); }
      break;
    }
  }
}

void setup() {
  servoA.attach(SERVO_A_PIN);
  servoB.attach(SERVO_B_PIN);
  for (uint8_t i = 0; i < 32; i++) history[i] = { 0, NEUTRAL_ANGLE };
  servoA.write(NEUTRAL_ANGLE);   // weaker servo first...
  delay(LEAD_MS);
  servoB.write(NEUTRAL_ANGLE);   // ...then the stronger one
  pinMode(RELAY_PIN, OUTPUT);
  setRelay(false);
  Serial.begin(115200);
  FastLED.addLeds<WS2812B, LED_PIN, GRB>(leds, NUM_LEDS);
  FastLED.setMaxPowerInVoltsAndMilliamps(5, MAX_MILLIAMPS);
  FastLED.setDither(0);   // dithering shimmers at low brightness when refreshes aren't steady

  // Quick test (about 1.5 s): sweep from soft red up to white, so you can see it's alive.
  FastLED.setBrightness(MAX_LEVEL);
  for (int level = 0; level <= 100; level += 5) {
    fill_solid(leds, NUM_LEDS, awakeColor(level));
    FastLED.show();
    delay(70);
  }
  Serial.println(F("Ready. Commands: A0-A100, Y, B, P0-P9, W"));
}

void loop() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n' || c == '\r') { if (len) { buf[len] = 0; handle(buf); len = 0; } }
    else if (len < sizeof(buf) - 1) buf[len++] = c;
  }

  setRelay(millis() < bubbleUntil);

  awake += (target - awake) * 0.05;               // glide to the new level
  if (fabs(target - awake) < 0.05) awake = target;
  updateServos();                                 // glides along with the lights

  // Brightness follows a curve that matches how eyes see brightness (dim steps
  // look bigger than bright ones), so the fade looks even. Kept at or below
  // MAX_LEVEL so the power cap never kicks in and fights the fade.
  float t = constrain(awake, 0, 100) / 100.0;
  uint8_t level = MIN_LEVEL + (uint8_t)((MAX_LEVEL - MIN_LEVEL) * t * t);

  // Only refresh the LEDs when something changed. Each refresh briefly pauses
  // everything (including listening to the cable), so fewer refreshes = fewer
  // garbled messages.
  static CRGB lastColor;
  static uint8_t lastLevel = 0;
  if (palette >= 0) {
    FastLED.setBrightness(level);
    drawPalette(palette);
    FastLED.show();
  } else {
    CRGB c = awakeColor(awake);
    if (c != lastColor || level != lastLevel) {
      lastColor = c; lastLevel = level;
      FastLED.setBrightness(level);
      fill_solid(leds, NUM_LEDS, c);
      FastLED.show();
    }
  }
  delay(20);
}
