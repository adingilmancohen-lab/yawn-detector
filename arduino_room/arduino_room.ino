// Yawn Detector room hardware: two MG995 servos and the bubble machine relay.
// USB serial (115200 baud):
//   A<n>,<n>  awake level (0 = bulged, 100 = flat). Both copies must match.
//   Y or B   run the bubble machine for one second.

#include <Servo.h>

#define RELAY_PIN        7
#define RELAY_ACTIVE_LOW false
#define BUBBLE_MS        1000
#define SERVO_A_PIN      9      // the weaker servo is on 9
#define SERVO_B_PIN      10
#define FLAT_ANGLE       160    // fully awake = flat
#define NEUTRAL_ANGLE    90     // neutral = halfway between flat and bulged
#define BULGED_ANGLE     20     // fully asleep = bulged
#define LEAD_MS          150    // the weaker servo (pin 9) moves this long before the pin 10 one, so they don't bind

Servo servoA, servoB;
float awake = 100, target = 100;
unsigned long bubbleUntil = 0;
char buf[16];
uint8_t len = 0;

void setRelay(bool on) {
  digitalWrite(RELAY_PIN, (on != RELAY_ACTIVE_LOW) ? HIGH : LOW);
}

// True if s is 1-3 digits and nothing else.
bool isNumber(const char *s) {
  uint8_t n = 0;
  for (; s[n]; n++) if (s[n] < '0' || s[n] > '9') return false;
  return n >= 1 && n <= 3;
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
  if ((s[0] == 'Y' || s[0] == 'B') && s[1] == 0) {
    bubbleUntil = millis() + BUBBLE_MS;
    Serial.print(F("ok: "));
    Serial.println(s);
  }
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
  Serial.println(F("Ready. Send A<n>,<n> (0-100), Y, or B."));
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
  updateServos();
  delay(20);
}
