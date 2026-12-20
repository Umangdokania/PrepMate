CREATE TABLE editor_drafts(
 user_id uuid REFERENCES users ON DELETE CASCADE,
 interview_id uuid REFERENCES interviews ON DELETE CASCADE,
 slot text NOT NULL,
 source text NOT NULL,
 revision uuid NOT NULL DEFAULT gen_random_uuid(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,slot)
);
INSERT INTO schema_versions(version) VALUES(10);
