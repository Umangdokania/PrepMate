ALTER TABLE documents ADD COLUMN analysis jsonb;
INSERT INTO schema_versions(version) VALUES (5);
