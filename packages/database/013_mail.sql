CREATE TABLE candidate_mail (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  kind text NOT NULL CHECK(kind IN ('welcome','interview','quiz')),
  interview_id uuid REFERENCES interviews ON DELETE CASCADE,
  attempt_id uuid REFERENCES quiz_attempts ON DELETE CASCADE,
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX candidate_mail_due ON candidate_mail(available_at) WHERE available_at IS NOT NULL;
INSERT INTO schema_versions(version) VALUES(13);
