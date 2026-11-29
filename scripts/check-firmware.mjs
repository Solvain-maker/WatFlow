import { readFile } from 'node:fs/promises'

const sketch = await readFile(new URL('../hardware/esp32_watflow.ino', import.meta.url), 'utf8')
const configExample = await readFile(new URL('../hardware/device_config.example.h', import.meta.url), 'utf8')
const checks = [
  ['TLS verifies a configured CA', sketch.includes('client.setCACert(ROOT_CA_PEM)') && !sketch.includes('setInsecure(')],
  ['TLS fails closed without a CA or synchronized time', /strlen\(ROOT_CA_PEM\) == 0\).*lastSendError = "tls_ca_missing"; return false/.test(sketch) && /time\(nullptr\) < 1700000000\).*lastSendError = "clock_unsynced"; return false/.test(sketch)],
  ['Unsent readings persist in LittleFS', sketch.includes('#include <LittleFS.h>') && sketch.includes('LittleFS.open(PENDING_FILE') && sketch.includes('enqueuePayload(payload)')],
  ['Queue rewrites recover after interrupted replacement', sketch.includes('PENDING_BACKUP_FILE') && sketch.includes('installPendingFile()')],
  ['Queue capacity is bounded and samples are retained in RAM on write failure', sketch.includes('MAX_PENDING_READINGS = 50') && sketch.includes('pulseCount += pulses')],
  ['Retries reuse reading IDs for API de-duplication', sketch.includes('reading_id') && sketch.includes('flushPending()')],
  ['UTC time is synchronized before transmission', sketch.includes('configTime(0, 0, "pool.ntp.org", "time.nist.gov")') && sketch.includes('time(nullptr) < 1700000000')],
  ['Readings report firmware version, signal strength, and bounded error categories', sketch.includes('FIRMWARE_VERSION') && sketch.includes('WiFi.RSSI()') && sketch.includes('last_send_error') && sketch.includes('http_5xx')],
  ['Secrets come from a local ignored header and examples are placeholders', sketch.includes('#include "device_config.h"') && configExample.includes('YOUR_WIFI_SSID') && configExample.includes('YOUR_WIFI_PASSWORD') && configExample.includes('wf_replace_with_token_from_equipment_page')],
]
let failed = false
for (const [name, passed] of checks) {
  console.log(`${passed ? 'PASS' : 'FAIL'} ${name}`)
  if (!passed) failed = true
}
if (failed) process.exit(1)
console.log('Firmware safety structure check passed. Compile and sensor calibration still require the hardware toolchain and device.')
