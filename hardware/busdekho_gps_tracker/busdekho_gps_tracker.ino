/*
 * BusDekho Physical GPS Tracker Firmware
 * Hardware: NodeMCU ESP8266 ESP-12E + NEO-6M GPS + 16x2 I2C LCD + Status LEDs
 *
 * Pin Mapping:
 *   GPS TX    -> D5 (GPIO14, SoftwareSerial RX at 9600 baud)
 *   LCD SDA   -> D7 (GPIO13, I2C SDA)
 *   LCD SCL   -> D6 (GPIO12, I2C SCL, I2C Address 0x27)
 *   Green LED -> D1 (GPIO5)
 *   Red LED   -> D2 (GPIO4)
 *   Serial Monitor: 115200 baud
 *
 * Required Arduino Libraries (Library Manager):
 *   - TinyGPSPlus by Mikal Hart
 *   - LiquidCrystal I2C by Frank de Brabander (or compatible 0x27 I2C LCD library)
 *   - EspSoftwareSerial (included with ESP8266 Arduino Core)
 */

#include <Arduino.h>
#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>
#include <WiFiClientSecureBearSSL.h>
#include <SoftwareSerial.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <TinyGPSPlus.h>
#include <time.h>

#include "secrets.h"
#include "certs.h"

// Hardware configuration
static const char* FIRMWARE_VERSION = "1.0.0";
static const uint8_t GPS_RX_PIN = D5;          // Connected to GPS TX
static const uint32_t GPS_BAUD = 9600;
static const uint32_t SERIAL_BAUD = 115200;

static const uint8_t LCD_SDA_PIN = D7;
static const uint8_t LCD_SCL_PIN = D6;
static const uint8_t LCD_I2C_ADDR = 0x27;

static const uint8_t GREEN_LED_PIN = D1;
static const uint8_t RED_LED_PIN = D2;

// Timing & retry constants (milliseconds)
static const unsigned long GPS_SEND_INTERVAL_MS = 10000UL;
static const unsigned long HEARTBEAT_INTERVAL_MS = 30000UL;
static const unsigned long GPS_MAX_AGE_MS = 5000UL;
static const unsigned long GPS_WIRING_WARN_MS = 12000UL;
static const unsigned long WIFI_RETRY_INTERVAL_MS = 10000UL;
static const unsigned long LCD_ROTATE_INTERVAL_MS = 3500UL;
static const uint16_t HTTP_TIMEOUT_MS = 8000;

// Peripheral instances
SoftwareSerial gpsSerial(GPS_RX_PIN);
TinyGPSPlus gps;
LiquidCrystal_I2C lcd(LCD_I2C_ADDR, 16, 2);
BearSSL::X509List trustAnchors(SUPABASE_ROOT_CA_PEM);

// Runtime state
unsigned long lastSendAttemptMs = 0;
unsigned long lastWifiAttemptMs = 0;
unsigned long lastLcdRotateMs = 0;
unsigned long lastLedToggleMs = 0;
unsigned long bootMs = 0;

bool timeSynced = false;
bool lastHttpOk = false;
int lastHttpCode = 0;
String lastServerMode = "init";
uint8_t consecutiveHttpErrors = 0;
uint8_t lcdPage = 0;
String cachedLine0 = "";
String cachedLine1 = "";

void setLeds(bool greenOn, bool redOn) {
  digitalWrite(GREEN_LED_PIN, greenOn ? HIGH : LOW);
  digitalWrite(RED_LED_PIN, redOn ? HIGH : LOW);
}

void writeLcd(const String& line0, const String& line1) {
  String l0 = line0.substring(0, 16);
  String l1 = line1.substring(0, 16);
  while (l0.length() < 16) l0 += ' ';
  while (l1.length() < 16) l1 += ' ';

  if (l0 != cachedLine0) {
    lcd.setCursor(0, 0);
    lcd.print(l0);
    cachedLine0 = l0;
  }
  if (l1 != cachedLine1) {
    lcd.setCursor(0, 1);
    lcd.print(l1);
    cachedLine1 = l1;
  }
}

void feedGps() {
  while (gpsSerial.available() > 0) {
    gps.encode(gpsSerial.read());
  }
}

bool hasFreshValidFix() {
  if (!gps.location.isValid() || gps.location.age() > GPS_MAX_AGE_MS) {
    return false;
  }
  double lat = gps.location.lat();
  double lng = gps.location.lng();
  if (!isfinite(lat) || !isfinite(lng)) return false;
  if (fabs(lat) < 0.0001 && fabs(lng) < 0.0001) return false;
  return true;
}

String buildRecordedAtIso() {
  if (!gps.date.isValid() || !gps.time.isValid() || gps.date.year() < 2024) {
    return "";
  }
  char buf[25];
  snprintf(
    buf,
    sizeof(buf),
    "%04d-%02d-%02dT%02d:%02d:%02dZ",
    gps.date.year(),
    gps.date.month(),
    gps.date.day(),
    gps.time.hour(),
    gps.time.minute(),
    gps.time.second()
  );
  return String(buf);
}

void ensureTimeSynced() {
  if (timeSynced) return;
  if (time(nullptr) > 1700000000L) {
    timeSynced = true;
    Serial.println(F("[NTP] System clock synchronized for TLS validation."));
    return;
  }
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  unsigned long waitStart = millis();
  while (time(nullptr) < 1700000000L && millis() - waitStart < 5000UL) {
    feedGps();
    delay(100);
  }
  if (time(nullptr) > 1700000000L) {
    timeSynced = true;
    Serial.println(F("[NTP] Clock sync complete."));
  } else {
    Serial.println(F("[NTP] Clock sync pending; will retry before HTTPS POST."));
  }
}

void connectWifiIfNeeded() {
  if (WiFi.status() == WL_CONNECTED) return;

  unsigned long now = millis();
  if (lastWifiAttemptMs != 0 && now - lastWifiAttemptMs < WIFI_RETRY_INTERVAL_MS) {
    return;
  }
  lastWifiAttemptMs = now;

  Serial.print(F("[WiFi] Connecting to "));
  Serial.println(WIFI_SSID);
  writeLcd("BusDekho GPS", "WiFi Connecting");
  setLeds(false, true);

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.persistent(false);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  unsigned long startWait = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startWait < 12000UL) {
    feedGps();
    delay(200);
    Serial.print('.');
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.print(F("[WiFi] Connected. IP: "));
    Serial.print(WiFi.localIP());
    Serial.print(F(" RSSI: "));
    Serial.print(WiFi.RSSI());
    Serial.println(F(" dBm"));
    ensureTimeSynced();
  } else {
    Serial.println(F("[WiFi] Connection timed out; will retry automatically."));
  }
}

String extractJsonStringField(const String& json, const char* key) {
  String pattern = String("\"") + key + "\":\"";
  int idx = json.indexOf(pattern);
  if (idx < 0) return "";
  int start = idx + pattern.length();
  int end = json.indexOf('"', start);
  if (end < 0) return "";
  return json.substring(start, end);
}

bool sendGpsPayload(bool fixValid) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println(F("[HTTP] Skipped send: Wi-Fi disconnected."));
    return false;
  }

  ensureTimeSynced();
  if (time(nullptr) < 1700000000L) {
    Serial.println(F("[TLS] NTP time not ready yet; skipping HTTPS request."));
    return false;
  }

  BearSSL::WiFiClientSecure client;
  client.setTrustAnchors(&trustAnchors);
  client.setBufferSizes(1024, 512);
  client.setTimeout(HTTP_TIMEOUT_MS);

  HTTPClient http;
  http.setTimeout(HTTP_TIMEOUT_MS);
  http.setReuse(false);

  if (!http.begin(client, SUPABASE_GPS_ENDPOINT)) {
    Serial.println(F("[HTTP] http.begin() failed."));
    return false;
  }

  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Token", DEVICE_TOKEN);
  http.addHeader("X-Device-ID", DEVICE_UID);

  String body = "{";
  body += "\"device_uid\":\"" + String(DEVICE_UID) + "\",";
  body += "\"firmware_version\":\"" + String(FIRMWARE_VERSION) + "\",";
  body += "\"fix_valid\":" + String(fixValid ? "true" : "false");

  if (gps.satellites.isValid()) {
    body += ",\"satellites\":" + String(gps.satellites.value());
  }
  if (gps.hdop.isValid()) {
    body += ",\"hdop\":" + String(gps.hdop.hdop(), 2);
  }

  if (fixValid) {
    body += ",\"latitude\":" + String(gps.location.lat(), 6);
    body += ",\"longitude\":" + String(gps.location.lng(), 6);
    if (gps.speed.isValid()) {
      body += ",\"speed_kmph\":" + String(gps.speed.kmph(), 1);
    }
    if (gps.course.isValid()) {
      body += ",\"heading\":" + String(gps.course.deg(), 1);
    }
    String recordedAt = buildRecordedAtIso();
    if (recordedAt.length() > 0) {
      body += ",\"recorded_at\":\"" + recordedAt + "\"";
    }
  }
  body += "}";

  Serial.print(F("[HTTP] POST "));
  Serial.println(body);

  int code = http.POST(body);
  lastHttpCode = code;
  String response = code > 0 ? http.getString() : http.errorToString(code);
  http.end();

  Serial.printf("[HTTP] Status: %d | Heap: %u | Body: %s\n", code, ESP.getFreeHeap(), response.c_str());

  if (code >= 200 && code < 300) {
    lastHttpOk = true;
    consecutiveHttpErrors = 0;
    String mode = extractJsonStringField(response, "mode");
    lastServerMode = mode.length() ? mode : "ok";
    return true;
  }

  lastHttpOk = false;
  if (consecutiveHttpErrors < 255) consecutiveHttpErrors++;
  lastServerMode = "err_" + String(code);
  return false;
}

void updateIndicatorsAndLcd() {
  unsigned long now = millis();
  bool wifiOk = WiFi.status() == WL_CONNECTED;
  bool gpsCharsOk = gps.charsProcessed() >= 10 || (now - bootMs) < GPS_WIRING_WARN_MS;
  bool fixOk = hasFreshValidFix();
  uint32_t sats = gps.satellites.isValid() ? gps.satellites.value() : 0;

  // LED state machine
  if (!wifiOk || !gpsCharsOk || consecutiveHttpErrors >= 3) {
    // Error condition: Red ON, Green OFF
    setLeds(false, true);
  } else if (fixOk && lastHttpOk) {
    // Healthy live tracking: Green ON, Red OFF
    setLeds(true, false);
  } else {
    // Searching for GPS fix or initial sync: slow blink Green
    if (now - lastLedToggleMs >= 600UL) {
      lastLedToggleMs = now;
      bool next = digitalRead(GREEN_LED_PIN) == LOW;
      setLeds(next, consecutiveHttpErrors > 0);
    }
  }

  // Rotate LCD view every 3.5 seconds when actively tracking
  if (now - lastLcdRotateMs >= LCD_ROTATE_INTERVAL_MS) {
    lastLcdRotateMs = now;
    lcdPage = (lcdPage + 1) % 2;
  }

  if (!wifiOk) {
    writeLcd("WiFi Disconnected", "Reconnecting...");
    return;
  }

  if (!gpsCharsOk) {
    writeLcd("GPS No Data", "Check D5/9600");
    return;
  }

  if (consecutiveHttpErrors >= 3) {
    writeLcd("API Err HTTP:" + String(lastHttpCode), "Retrying sync...");
    return;
  }

  if (!fixOk) {
    String l0 = "WiFi OK  SAT:" + String(sats);
    String l1 = (lastHttpOk ? "Standby " : "Wait ") + String("GPS Fix");
    writeLcd(l0, l1);
    return;
  }

  if (lcdPage == 0) {
    String modeTag = lastServerMode == "tracking" ? "LIVE" : (lastServerMode == "standby" ? "STBY" : "OK");
    String l0 = modeTag + " SAT:" + String(sats) + " " + String((int)round(gps.speed.isValid() ? gps.speed.kmph() : 0)) + "k";
    String l1 = String(gps.location.lat(), 4) + "," + String(gps.location.lng(), 4);
    writeLcd(l0, l1);
  } else {
    String l0 = "BusDekho Tracker";
    String l1 = "HTTP:" + String(lastHttpCode) + " " + lastServerMode;
    writeLcd(l0, l1);
  }
}

void logDiagnostics(bool fixOk) {
  Serial.printf(
    "[DIAG] WiFi=%s RSSI=%d Chars=%lu FailCRC=%lu Fix=%s Sats=%lu HDOP=%.2f Spd=%.1fkm/h Mode=%s\n",
    WiFi.status() == WL_CONNECTED ? "OK" : "DOWN",
    WiFi.status() == WL_CONNECTED ? WiFi.RSSI() : 0,
    gps.charsProcessed(),
    gps.failedChecksum(),
    fixOk ? "VALID" : "WAIT",
    gps.satellites.isValid() ? gps.satellites.value() : 0UL,
    gps.hdop.isValid() ? gps.hdop.hdop() : 99.9,
    gps.speed.isValid() ? gps.speed.kmph() : 0.0,
    lastServerMode.c_str()
  );
}

void setup() {
  Serial.begin(SERIAL_BAUD);
  delay(200);
  Serial.println();
  Serial.println(F("=== BusDekho NodeMCU ESP8266 GPS Tracker ==="));
  Serial.printf("Device UID: %s | Firmware: %s\n", DEVICE_UID, FIRMWARE_VERSION);

  pinMode(GREEN_LED_PIN, OUTPUT);
  pinMode(RED_LED_PIN, OUTPUT);
  setLeds(false, true);

  Wire.begin(LCD_SDA_PIN, LCD_SCL_PIN);
  lcd.init();
  lcd.backlight();
  writeLcd("BusDekho GPS", "Booting...");

  gpsSerial.begin(GPS_BAUD);
  bootMs = millis();

  connectWifiIfNeeded();
}

void loop() {
  feedGps();
  connectWifiIfNeeded();

  unsigned long now = millis();
  bool fixOk = hasFreshValidFix();
  unsigned long interval = fixOk ? GPS_SEND_INTERVAL_MS : HEARTBEAT_INTERVAL_MS;

  if (lastSendAttemptMs == 0 || (now - lastSendAttemptMs >= interval)) {
    lastSendAttemptMs = now;
    logDiagnostics(fixOk);

    if (WiFi.status() == WL_CONNECTED) {
      // Flash green briefly while transmitting if already fixed
      bool ok = sendGpsPayload(fixOk);
      if (ok && fixOk) {
        setLeds(false, false);
        delay(60);
        setLeds(true, false);
      }
    }
  }

  updateIndicatorsAndLcd();
  feedGps();
  delay(20);
}
