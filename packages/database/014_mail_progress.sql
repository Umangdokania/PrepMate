ALTER TABLE candidate_mail ADD COLUMN previous_score numeric;
ALTER TABLE candidate_mail ADD COLUMN practice_index integer NOT NULL DEFAULT 0;
INSERT INTO schema_versions(version) VALUES(14);
