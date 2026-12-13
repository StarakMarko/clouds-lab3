CREATE TABLE IF NOT EXISTS measurements (
  sensor_id   text             NOT NULL,
  sensor_type text             NOT NULL,
  value       double precision NOT NULL,
  unit        text             NOT NULL,
  lat         double precision NOT NULL,
  lon         double precision NOT NULL,
  measured_at timestamptz      NOT NULL,
  is_anomaly  boolean          NOT NULL,
  object_key  text,
  PRIMARY KEY (sensor_id, measured_at)
)
