ALTER TABLE interviews ADD COLUMN IF NOT EXISTS paused_ms double precision NOT NULL DEFAULT 0;
UPDATE interviews SET updated_at=now() WHERE state='paused';
INSERT INTO schema_versions(version) VALUES (8);
