ALTER TABLE devices ADD COLUMN firmware_version TEXT NOT NULL DEFAULT '';
ALTER TABLE devices ADD COLUMN signal_rssi INTEGER;
ALTER TABLE devices ADD COLUMN last_error TEXT NOT NULL DEFAULT '';
ALTER TABLE devices ADD COLUMN last_error_at TEXT;
CREATE INDEX IF NOT EXISTS idx_devices_business_seen ON devices(business_id,last_seen_at);
