ALTER TABLE users ADD COLUMN auth_subject uuid UNIQUE;
CREATE TABLE auth_flows(digest text PRIMARY KEY, verifier text NOT NULL, expires timestamptz NOT NULL);
INSERT INTO schema_versions(version) VALUES (2);
