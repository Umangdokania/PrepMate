ALTER TABLE ai_dispatch ADD COLUMN settled boolean NOT NULL DEFAULT false;
UPDATE ai_dispatch SET settled=true WHERE result IS NOT NULL OR reserved=0;
INSERT INTO schema_versions(version) VALUES(11);
