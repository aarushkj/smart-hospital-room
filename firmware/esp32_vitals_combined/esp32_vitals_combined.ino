/*
  ========================================================================
  AI-Powered Smart Hospital Room — Combined Vitals Node
  MAX30102 (HR + SpO2) + MLX90614 (body temp) on ONE shared I2C bus
  Target: ESP32 DevKit V1
  ========================================================================

  WIRING (both sensors in parallel on the same 4 wires):
  -------------------------------------------------------------
  Sensor pin      MAX30102     MLX90614 (GY-906)    ESP32
  -------------------------------------------------------------
  VIN             VIN          VIN                  3.3V
  GND             GND          GND                  GND
  SDA             SDA          SDA                  GPIO 21
  SCL             SCL          SCL                  GPIO 22
  INT             not used     -                    -
  -------------------------------------------------------------
  I2C addresses: MAX30102 = 0x57, MLX90614 = 0x5A (no conflict).

  WHY 100 kHz: the MLX90614 speaks SMBus and is only rated to 100 kHz.
  The MAX30102 is fine at 100 kHz too (it only produces 25 samples/s here),
  so the whole bus runs at 100 kHz. Running at 400 kHz is the most common
  reason the MLX "disappears" when both sensors are connected.

  Libraries (Library Manager):
  - "SparkFun MAX3010x Pulse and Proximity Sensor Library"
  - "Adafruit MLX90614 Library"

  OUTPUT: one JSON line per second on Serial (115200), e.g.
  {"ms":12000,"finger":true,"hr":74,"spo2":98,"tempC":36.4,"ambC":29.1}
  Fields are null while a sensor is missing or still calibrating.
  This is the same shape the backend/MQTT step will publish later.
  ========================================================================
*/

#include <Wire.h>
#include <Adafruit_MLX90614.h>
#include "MAX30105.h"
#include "spo2_algorithm.h"

#define I2C_SDA 21
#define I2C_SCL 22
#define I2C_HZ  100000

const uint32_t FINGER_THRESHOLD = 50000;   // IR below this = no finger
const unsigned long REPORT_MS   = 1000;    // print one reading per second
const unsigned long RETRY_MS    = 3000;    // retry a missing sensor every 3 s
const float TEMP_OFFSET_C       = 0.0;     // calibrate against a clinical thermometer

MAX30105 pox;
Adafruit_MLX90614 mlx;
bool poxOk = false, mlxOk = false;

// Rolling 4-second window for Maxim's algorithm (100 samples @ 25 sps)
#define BUF 100
uint32_t irBuf[BUF], redBuf[BUF];
uint8_t filled = 0;
uint8_t newSinceCalc = 0;

int32_t spo2 = 0, hr = 0;
int8_t spo2Valid = 0, hrValid = 0;
bool finger = false;
float tempC = NAN, ambC = NAN;

unsigned long lastReport = 0, lastRetry = 0;

bool initPox() {
  if (!pox.begin(Wire, I2C_SPEED_STANDARD)) return false;
  // brightness 60 (~12 mA), avg 4, Red+IR, 100 sps, 411 us, 4096 range
  // 100 sps / avg 4 = 25 effective sps, which the Maxim algorithm expects.
  pox.setup(60, 4, 2, 100, 411, 4096);
  return true;
}

bool initMlx() {
  return mlx.begin();   // address 0x5A on Wire
}

void initSensors() {
  if (!poxOk) {
    poxOk = initPox();
    Serial.println(poxOk ? "[OK] MAX30102 found at 0x57" : "[--] MAX30102 not found (0x57)");
  }
  if (!mlxOk) {
    mlxOk = initMlx();
    Serial.println(mlxOk ? "[OK] MLX90614 found at 0x5A" : "[--] MLX90614 not found (0x5A)");
  }
  Wire.setClock(I2C_HZ);  // library begin() calls can change the clock; force 100 kHz
}

void resetPpg() {
  filled = 0;
  newSinceCalc = 0;
  hrValid = spo2Valid = 0;
}

void pushSample(uint32_t red, uint32_t ir) {
  if (filled < BUF) {
    redBuf[filled] = red;
    irBuf[filled] = ir;
    filled++;
  } else {
    memmove(redBuf, redBuf + 1, (BUF - 1) * sizeof(uint32_t));
    memmove(irBuf,  irBuf  + 1, (BUF - 1) * sizeof(uint32_t));
    redBuf[BUF - 1] = red;
    irBuf[BUF - 1]  = ir;
  }
  newSinceCalc++;
}

void servicePox() {
  if (!poxOk) return;
  pox.check();                         // pull any new samples from the FIFO
  while (pox.available()) {
    uint32_t red = pox.getFIFORed();   // oldest unread sample (not just the newest)
    uint32_t ir  = pox.getFIFOIR();
    pox.nextSample();

    if (ir < FINGER_THRESHOLD) {
      if (finger) resetPpg();
      finger = false;
      continue;
    }
    finger = true;
    pushSample(red, ir);
  }

  // Recompute once the window is full, then every 25 new samples (~1 s)
  if (filled == BUF && newSinceCalc >= 25) {
    newSinceCalc = 0;
    maxim_heart_rate_and_oxygen_saturation(irBuf, BUF, redBuf,
                                           &spo2, &spo2Valid, &hr, &hrValid);
    if (hr < 40 || hr > 180)    hrValid = 0;
    if (spo2 < 70 || spo2 > 100) spo2Valid = 0;
  }
}

void readMlx() {
  if (!mlxOk) { tempC = ambC = NAN; return; }
  float obj = mlx.readObjectTempC();
  float amb = mlx.readAmbientTempC();
  if (isnan(obj) || isnan(amb) || obj > 380.0) {   // read failure -> re-detect
    mlxOk = false;
    tempC = ambC = NAN;
    return;
  }
  tempC = obj + TEMP_OFFSET_C;
  ambC  = amb;
}

void printNum(const char* key, bool ok, float v, int decimals) {
  Serial.print(",\""); Serial.print(key); Serial.print("\":");
  if (ok) Serial.print(v, decimals); else Serial.print("null");
}

void report() {
  Serial.print("{\"ms\":");    Serial.print(millis());
  Serial.print(",\"finger\":"); Serial.print(finger ? "true" : "false");
  printNum("hr",    poxOk && finger && hrValid,   (float)hr,   0);
  printNum("spo2",  poxOk && finger && spo2Valid, (float)spo2, 0);
  printNum("tempC", !isnan(tempC), tempC, 1);
  printNum("ambC",  !isnan(ambC),  ambC,  1);
  Serial.println("}");
}

void setup() {
  Serial.begin(115200);
  delay(1500);
  Serial.println("\n=== Smart Hospital Room - Combined Vitals Node ===");
  Wire.begin(I2C_SDA, I2C_SCL);
  Wire.setClock(I2C_HZ);
  initSensors();
  if (poxOk) Serial.println("Place a finger on the MAX30102; HR/SpO2 appear after ~4-5 s.");
}

void loop() {
  unsigned long now = millis();

  servicePox();   // runs every loop so the FIFO never overflows

  if ((!poxOk || !mlxOk) && now - lastRetry >= RETRY_MS) {
    lastRetry = now;
    initSensors();
  }

  if (now - lastReport >= REPORT_MS) {
    lastReport = now;
    readMlx();
    report();
  }
}
