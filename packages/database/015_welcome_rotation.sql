CREATE TABLE welcome_rotation(singleton boolean PRIMARY KEY CHECK(singleton), position_index integer NOT NULL);
INSERT INTO welcome_rotation VALUES(true,0);
INSERT INTO schema_versions(version) VALUES(15);
