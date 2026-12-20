ALTER TABLE lessons ADD COLUMN generation_state text NOT NULL DEFAULT 'manual' CHECK(generation_state IN ('manual','queued','running','ready','attention'));
ALTER TABLE lessons ADD COLUMN lease_until timestamptz;
UPDATE lessons SET generation_state='ready' WHERE content ? 'choices';
CREATE INDEX lessons_work_queue ON lessons(generation_state,lease_until) WHERE generation_state IN ('queued','running');
INSERT INTO schema_versions(version) VALUES (7);
