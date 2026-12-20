ALTER TABLE submissions ADD COLUMN interview_id uuid REFERENCES interviews ON DELETE CASCADE;
CREATE INDEX submissions_interview ON submissions(interview_id);
CREATE TABLE companies(name text PRIMARY KEY,industry text NOT NULL,overview text NOT NULL,source text,verified_on date);
INSERT INTO companies(name,industry,overview,source,verified_on) VALUES
('Microsoft','Technology','Microsoft publishes candidate preparation and interview tips. Consult the role listing for its specific requirements.','https://careers.microsoft.com/v2/global/en/hiring-tips/interview-tips.html','2026-12-08'),
('Amazon','Technology and commerce','Amazon describes its interview loop and links to preparation resources on its public hiring site.','https://atoz.amazon/en-us/jobs/hiring-process','2026-12-08');
INSERT INTO schema_versions(version) VALUES (3);
