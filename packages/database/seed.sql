INSERT INTO companies(name,industry,overview) VALUES
('Google','Technology','Company target for a candidate-defined practice session.'),
('Meta','Technology','Company target for a candidate-defined practice session.'),
('Apple','Technology','Company target for a candidate-defined practice session.'),
('Infosys','IT services','Company target for a candidate-defined practice session.'),
('TCS','IT services','Company target for a candidate-defined practice session.'),
('Wipro','IT services','Company target for a candidate-defined practice session.'),
('Accenture','Consulting','Company target for a candidate-defined practice session.'),
('Deloitte','Professional services','Company target for a candidate-defined practice session.'),
('IBM','Technology','Company target for a candidate-defined practice session.'),
('Adobe','Software','Company target for a candidate-defined practice session.'),
('Oracle','Technology','Company target for a candidate-defined practice session.'),
('Capgemini','IT services','Company target for a candidate-defined practice session.')
ON CONFLICT(name) DO NOTHING;

