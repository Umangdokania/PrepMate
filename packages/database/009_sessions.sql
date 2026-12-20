ALTER TABLE sessions ADD COLUMN public_id uuid DEFAULT gen_random_uuid() NOT NULL UNIQUE;
ALTER TABLE sessions ADD COLUMN signed_in timestamptz;
ALTER TABLE sessions ALTER COLUMN signed_in SET DEFAULT now();
INSERT INTO schema_versions(version) VALUES(9);
