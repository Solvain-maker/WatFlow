CREATE UNIQUE INDEX IF NOT EXISTS idx_consumption_reading_id_unique
  ON consumption(reading_id)
  WHERE reading_id IS NOT NULL;
