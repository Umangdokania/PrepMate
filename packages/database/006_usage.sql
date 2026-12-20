ALTER TABLE usage_records ADD COLUMN estimated_usd numeric(16,8);
INSERT INTO schema_versions(version) VALUES (6);
