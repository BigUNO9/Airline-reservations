-- Synthetic inventory only; no real airlines/passengers/payments.
INSERT INTO airports(code,name,city) VALUES
('ATL','Hartsfield–Jackson Atlanta International','Atlanta'),
('MCO','Orlando International','Orlando'),
('ORD','O’Hare International','Chicago'),
('DFW','Dallas Fort Worth International','Dallas')
ON DUPLICATE KEY UPDATE name=VALUES(name),city=VALUES(city);
INSERT INTO aircraft(registration,model) VALUES ('N-ORA-101','Course Demo A320 (4 × 4 seats)'),('N-ORA-202','Course Demo A320 (4 × 4 seats)')
ON DUPLICATE KEY UPDATE model=VALUES(model);
INSERT IGNORE INTO seats(aircraft_id,label)
SELECT a.id, concat(r.n,c.letter) FROM aircraft a
CROSS JOIN (SELECT 1 n UNION SELECT 2 UNION SELECT 3 UNION SELECT 4) r
CROSS JOIN (SELECT 'A' letter UNION SELECT 'B' UNION SELECT 'C' UNION SELECT 'D') c
WHERE a.registration IN ('N-ORA-101','N-ORA-202');
INSERT INTO flights(flight_number,origin_airport_id,destination_airport_id) VALUES
('OR101',(SELECT id FROM airports WHERE code='ATL'),(SELECT id FROM airports WHERE code='MCO')),
('OR102',(SELECT id FROM airports WHERE code='MCO'),(SELECT id FROM airports WHERE code='ATL')),
('OR205',(SELECT id FROM airports WHERE code='ATL'),(SELECT id FROM airports WHERE code='ORD')),
('OR310',(SELECT id FROM airports WHERE code='DFW'),(SELECT id FROM airports WHERE code='ATL'))
ON DUPLICATE KEY UPDATE flight_number=VALUES(flight_number);
INSERT IGNORE INTO flight_instances(flight_id,aircraft_id,departure_at,arrival_at) VALUES
((SELECT id FROM flights WHERE flight_number='OR101'),(SELECT id FROM aircraft WHERE registration='N-ORA-101'),'2026-12-10 14:00:00','2026-12-10 15:25:00'),
((SELECT id FROM flights WHERE flight_number='OR101'),(SELECT id FROM aircraft WHERE registration='N-ORA-101'),'2026-12-12 10:00:00','2026-12-12 11:25:00'),
((SELECT id FROM flights WHERE flight_number='OR102'),(SELECT id FROM aircraft WHERE registration='N-ORA-202'),'2026-12-10 18:00:00','2026-12-10 19:30:00'),
((SELECT id FROM flights WHERE flight_number='OR205'),(SELECT id FROM aircraft WHERE registration='N-ORA-202'),'2026-12-16 09:00:00','2026-12-16 10:55:00'),
((SELECT id FROM flights WHERE flight_number='OR310'),(SELECT id FROM aircraft WHERE registration='N-ORA-101'),'2026-12-18 08:00:00','2026-12-18 10:05:00');
INSERT IGNORE INTO fares(flight_instance_id,base_cents)
SELECT fi.id, CASE f.flight_number WHEN 'OR101' THEN 17500 WHEN 'OR102' THEN 18400 WHEN 'OR205' THEN 21900 ELSE 19900 END
FROM flight_instances fi JOIN flights f ON f.id=fi.flight_id;
