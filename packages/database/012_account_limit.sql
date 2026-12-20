UPDATE ai_connections SET token_limit=50000 WHERE token_limit>50000;
ALTER TABLE ai_connections ALTER COLUMN token_limit SET DEFAULT 50000;
ALTER TABLE ai_connections ADD CONSTRAINT max_account_budget CHECK (token_limit<=50000);
INSERT INTO schema_versions(version) VALUES(12);
