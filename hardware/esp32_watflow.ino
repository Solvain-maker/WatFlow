/*
 * WatFlow ESP32 Production Starter Sketch
 * Reads a YF-S201 Hall-effect water flow sensor and posts volume consumed per sample interval
 * over HTTPS to POST /api/devices/readings with x-device-token authentication.
 */

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <LittleFS.h>
#include <time.h>
#include <esp_mac.h>
#include "device_config.h" // Copy device_config.example.h locally and fill it; the real file is git-ignored.

// YF-S201 pulse pin (approx. 450 pulses per liter, calibrate per sensor)
const int FLOW_SENSOR_PIN = 27;
const float PULSES_PER_LITER = 450.0;
const unsigned long REPORT_INTERVAL_MS = 60000;
const char* PENDING_FILE = "/pending.jsonl";
const char* PENDING_TEMP_FILE = "/pending.tmp";
const char* PENDING_BACKUP_FILE = "/pending.bak";
const int MAX_PENDING_READINGS = 50;
const char* FIRMWARE_VERSION = "0.2.0";

volatile unsigned long pulseCount = 0;
unsigned long lastReportMs = 0;
unsigned long accumulatedIntervalSeconds = 0;
String lastSendError = "";

void IRAM_ATTR onFlowPulse() {
  pulseCount++;
}

void ensureWifiConnected() {
  if (WiFi.status() == WL_CONNECTED) return;
  WiFi.disconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 15000) {
    delay(500);
  }
}

bool postPayload(const String& payload) {
  if (strlen(ROOT_CA_PEM) == 0) { lastSendError = "tls_ca_missing"; return false; }
  if (time(nullptr) < 1700000000) { lastSendError = "clock_unsynced"; return false; }
  ensureWifiConnected();
  if (WiFi.status() != WL_CONNECTED) { lastSendError = "wifi_disconnected"; return false; }

  WiFiClientSecure client;
  client.setCACert(ROOT_CA_PEM);

  HTTPClient http;
  if (!http.begin(client, WATFLOW_ENDPOINT)) { lastSendError = "http_begin_failed"; return false; }
  http.setTimeout(8000);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("x-device-token", DEVICE_TOKEN);

  int code = http.POST(payload);
  http.end();
  if (code >= 200 && code < 300) { lastSendError = ""; return true; }
  lastSendError = code >= 500 ? "http_5xx" : code >= 400 ? "http_4xx" : "http_connection_failed";
  return false;
}

bool installPendingFile() {
  LittleFS.remove(PENDING_BACKUP_FILE);
  const bool hadCurrent = LittleFS.exists(PENDING_FILE);
  if (hadCurrent && !LittleFS.rename(PENDING_FILE, PENDING_BACKUP_FILE)) return false;
  if (!LittleFS.rename(PENDING_TEMP_FILE, PENDING_FILE)) {
    if (hadCurrent) LittleFS.rename(PENDING_BACKUP_FILE, PENDING_FILE);
    return false;
  }
  LittleFS.remove(PENDING_BACKUP_FILE);
  return true;
}

bool rewritePending(bool dropFirst, const String& appendPayload = "") {
  File source = LittleFS.open(PENDING_FILE, FILE_READ);
  File target = LittleFS.open(PENDING_TEMP_FILE, FILE_WRITE);
  if (!target) { if (source) source.close(); return false; }
  int count = 0;
  bool skipped = false;
  if (source) {
    while (source.available()) {
      String line = source.readStringUntil('\n');
      line.trim();
      if (!line.length()) continue;
      if (dropFirst && !skipped) { skipped = true; continue; }
      if (++count > MAX_PENDING_READINGS) { source.close(); target.close(); LittleFS.remove(PENDING_TEMP_FILE); return false; }
      target.println(line);
    }
    source.close();
  }
  if (appendPayload.length()) {
    if (count >= MAX_PENDING_READINGS) { target.close(); LittleFS.remove(PENDING_TEMP_FILE); return false; }
    target.println(appendPayload);
  }
  target.flush();
  target.close();
  return installPendingFile();
}

bool enqueuePayload(const String& payload) {
  if (!payload.length()) return false;
  return rewritePending(false, payload);
}

void flushPending() {
  for (int sent = 0; sent < 5 && LittleFS.exists(PENDING_FILE); sent++) {
    File source = LittleFS.open(PENDING_FILE, FILE_READ);
    if (!source) return;
    String first = source.readStringUntil('\n');
    source.close();
    first.trim();
    if (!first.length()) { LittleFS.remove(PENDING_FILE); return; }
    if (!postPayload(first)) return;
    if (!rewritePending(true)) return; // A retry is safe: the server deduplicates reading_id.
  }
}

String makeReadingPayload(float value, unsigned long intervalSeconds, const String& readingId) {
  const String rssi = WiFi.status() == WL_CONNECTED ? String(WiFi.RSSI()) : String("null");
  return String("{\"reading_id\":\"") + readingId +
         "\",\"timestamp\":\"" + isoUtcTimestamp() +
         "\",\"interval_seconds\":" + String(intervalSeconds) +
         ",\"resource_type\":\"water\",\"consumption_value\":" + String(value, 4) +
         ",\"measurement_unit\":\"m3\",\"firmware_version\":\"" + FIRMWARE_VERSION +
         "\",\"signal_rssi\":" + rssi +
         ",\"last_send_error\":\"" + lastSendError + "\"}";
}

String isoUtcTimestamp() {
  time_t now;
  time(&now);
  struct tm tmNow;
  gmtime_r(&now, &tmNow);
  char buffer[21];
  strftime(buffer, sizeof(buffer), "%Y-%m-%dT%H:%M:%SZ", &tmNow);
  return String(buffer);
}

String newReadingId() {
  uint64_t chipId = ESP.getEfuseMac();
  return String(chipId, HEX) + "-" + String(millis(), DEC) + "-" + String(random(1000000), DEC);
}

void setup() {
  Serial.begin(115200);
  if (!LittleFS.begin(false)) Serial.println("LittleFS unavailable; offline readings cannot be queued.");
  if (!LittleFS.exists(PENDING_FILE) && LittleFS.exists(PENDING_BACKUP_FILE)) LittleFS.rename(PENDING_BACKUP_FILE, PENDING_FILE);
  pinMode(FLOW_SENSOR_PIN, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(FLOW_SENSOR_PIN), onFlowPulse, FALLING);
  ensureWifiConnected();
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  lastReportMs = millis();
}

void loop() {
  unsigned long now = millis();
  if (now - lastReportMs >= REPORT_INTERVAL_MS) {
    accumulatedIntervalSeconds += (now - lastReportMs) / 1000;
    lastReportMs = now;
    if (time(nullptr) < 1700000000) {
      Serial.println("Waiting for synchronized UTC time; retaining sensor pulses in memory.");
      return;
    }
    noInterrupts();
    unsigned long pulses = pulseCount;
    pulseCount = 0;
    interrupts();

    float liters = pulses / PULSES_PER_LITER;
    float cubicMeters = liters / 1000.0;
    const String readingId = newReadingId();
    const unsigned long intervalSeconds = accumulatedIntervalSeconds;
    accumulatedIntervalSeconds = 0;
    const String payload = makeReadingPayload(cubicMeters, intervalSeconds, readingId);
    if (LittleFS.exists(PENDING_FILE)) {
      if (!enqueuePayload(payload)) {
        noInterrupts();
        pulseCount += pulses;
        interrupts();
        accumulatedIntervalSeconds += intervalSeconds;
        Serial.println("Offline queue is full or could not be saved; retaining sample in memory and retrying.");
      } else {
        flushPending();
      }
    } else if (!postPayload(payload)) {
      if (!enqueuePayload(payload)) {
        noInterrupts();
        pulseCount += pulses;
        interrupts();
        accumulatedIntervalSeconds += intervalSeconds;
        Serial.println("Could not persist unsent reading; retaining sample in memory and retrying.");
      }
      else flushPending();
    }
  }
}
