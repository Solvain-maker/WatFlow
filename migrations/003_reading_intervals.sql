CREATE INDEX IF NOT EXISTS idx_consumption_resource_timestamp
  ON consumption(resource_type,timestamp);
