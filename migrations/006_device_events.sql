CREATE TABLE IF NOT EXISTS device_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id INTEGER NOT NULL,
  reading_id TEXT NOT NULL,
  firmware_version TEXT NOT NULL DEFAULT '',
  signal_rssi INTEGER,
  error_category TEXT NOT NULL DEFAULT '',
  received_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_device_events_device_received ON device_events(device_id,received_at DESC);
