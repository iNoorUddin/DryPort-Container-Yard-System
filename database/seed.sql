-- database/seed.sql
-- Sample data for the dry port (all made up, SCP-3). Run after schema.sql.
-- Safe to re-run: it empties all tables and restarts the id counters first.

TRUNCATE TABLE payments, invoices, tariffs, appointments, time_slots, movements,
               customs_records, stays, yard_locations, yard_stacks, yard_blocks,
               yard_zones, drivers, transport_companies, containers, consignments,
               customers, settings, users
RESTART IDENTITY CASCADE;

-- 1. users (ids 1-6). Password of every demo user: Port@2026 (stored as bcrypt hashes).
INSERT INTO users (login_name, password_hash, full_name, role) VALUES
 ('admin_ali',   '$2b$12$wPgre8.8PqhfkWMz4QpLmu2DcaYv1RWcq1LhLVpqgVuklx5ZGA2M6', 'Ali Raza',     'admin'),                -- 1
 ('gate_bilal',  '$2b$12$vvHJn4p/8Ge70bxRBKgrteBP9WyTsyRc48raLl95GmSKjFhds4UNO', 'Bilal Ahmed',  'gate_officer'),         -- 2
 ('yard_sana',   '$2b$12$d8EbRqctT9ykcun/F/a9MeZh8kTOM0/gjOaVSSVvubc3vLD7QCrQS', 'Sana Malik',   'yard_supervisor'),      -- 3
 ('docs_hina',   '$2b$12$C2lWi6T9xCS1JldyvafDZOv/RI7xjyuKkc9ogzAli2qzx1bRHLgri', 'Hina Farooq',  'documentation_clerk'),  -- 4
 ('bill_kamran', '$2b$12$wmSTlFSVN9HKtRyk2AzaLeMmciVCgSX9oey994d6hF7KV0HJUbTki', 'Kamran Siddiqui', 'billing_clerk'),    -- 5
 ('gate_zara',   '$2b$12$vpv8yOWyWiz4gFANwe3Nouswx6AXtiHFX0CM6ITIU4uuFpsv/86OO', 'Zara Khan',    'gate_officer');         -- 6

-- 2. settings (assumed values from Rules List section 16)
INSERT INTO settings (setting_key, setting_value, description, updated_by) VALUES
 ('free_days',           '3',     'Free storage days from gate-in', 1),
 ('max_stack_height',    '4',     'Maximum tiers per stack', 1),
 ('slot_length_minutes', '60',    'Appointment slot length', 1),
 ('max_trucks_per_slot', '10',    'Maximum trucks per slot', 1),
 ('work_start_time',     '08:00', 'Working hours start', 1),
 ('work_end_time',       '18:00', 'Working hours end', 1),
 ('max_weight_20ft_kg',  '28000', 'Assumed max loaded weight, 20 ft', 1),
 ('max_weight_40ft_kg',  '30000', 'Assumed max loaded weight, 40 ft', 1);

-- 3. customers (ids 1-6)
INSERT INTO customers (customer_code, name, customer_type, phone, email, address) VALUES
 ('CUST001', 'Karachi Textile Imports', 'importer',      '021-3555001', 'info@kti.example',  'SITE Area, Karachi'),     -- 1
 ('CUST002', 'Pak Auto Parts Ltd',      'importer',      '021-3555002', 'sales@pap.example', 'Korangi, Karachi'),       -- 2
 ('CUST003', 'Sindh Chemicals Co',      'importer',      '021-3555003', NULL,                'Port Qasim, Karachi'),    -- 3
 ('CUST004', 'Oceanic Shipping Lines',  'shipping_line', '021-3555004', 'ops@osl.example',   'Clifton, Karachi'),       -- 4
 ('CUST005', 'Fresh Foods Trading',     'importer',      '021-3555005', NULL,                'Lyari, Karachi'),         -- 5
 ('CUST006', 'Indus Electronics',       'importer',      '021-3555006', 'buy@indus.example', 'Saddar, Karachi');        -- 6

-- 4. consignments (ids 1-7)
INSERT INTO consignments (bill_of_lading_no, customer_id, vessel_name, voyage_no, vessel_arrival_date) VALUES
 ('KTI-2611-001', 1, 'MV Karachi Star',  '041E', '2026-11-01'),  -- 1
 ('PAP-2611-002', 2, 'MV Indus Pearl',   '112W', '2026-11-03'),  -- 2
 ('SCC-2611-003', 3, 'MV Arabian Wave',  '077E', '2026-11-05'),  -- 3
 ('FFT-2611-004', 5, 'MV Gwadar Spirit', '019E', '2026-11-08'),  -- 4
 ('IEL-2611-005', 6, 'MV Sea Falcon',    '203W', '2026-11-10'),  -- 5
 ('KTI-2610-006', 1, 'MV Indus Pearl',   '108W', '2026-10-12'),  -- 6
 ('SCC-2610-007', 3, 'MV Arabian Wave',  '071E', '2026-10-14');  -- 7

-- 5. containers (ids 1-7)
INSERT INTO containers (container_no, size_ft) VALUES
 ('MSCU1234567', 40),  -- 1 (has two stays)
 ('MAEU7654321', 20),  -- 2
 ('TGHU2468135', 40),  -- 3
 ('CMAU1357924', 20),  -- 4
 ('HLCU9876543', 40),  -- 5
 ('OOLU1122334', 20),  -- 6
 ('TCNU5566778', 40);  -- 7

-- 6. transport_companies (ids 1-5)
INSERT INTO transport_companies (name, phone) VALUES
 ('Karachi Freight Movers',  '021-3777001'),  -- 1
 ('Indus Haulage',           '021-3777002'),  -- 2
 ('Port Qasim Carriers',     '021-3777003'),  -- 3
 ('Sea-to-Road Logistics',   '021-3777004'),  -- 4
 ('Hub Transporters',        '021-3777005');  -- 5

-- 7. drivers (ids 1-8)
INSERT INTO drivers (transport_company_id, full_name, phone, license_no) VALUES
 (1, 'Imran Shah',      '0300-1110001', 'LIC-KHI-1001'),  -- 1
 (1, 'Farhan Qureshi',  '0300-1110002', 'LIC-KHI-1002'),  -- 2
 (2, 'Tariq Mehmood',   '0300-1110003', 'LIC-KHI-1003'),  -- 3
 (2, 'Asif Raza',       '0300-1110004', NULL),            -- 4
 (3, 'Nadeem Baloch',   '0300-1110005', 'LIC-KHI-1005'),  -- 5
 (3, 'Shahid Khan',     '0300-1110006', 'LIC-KHI-1006'),  -- 6
 (4, 'Rashid Ali',      '0300-1110007', 'LIC-KHI-1007'),  -- 7
 (5, 'Yasir Hussain',   '0300-1110008', 'LIC-KHI-1008');  -- 8

-- 8. yard_zones (ids 1-3)
INSERT INTO yard_zones (zone_type, name) VALUES
 ('general',      'General Zone A'),       -- 1
 ('hazardous',    'Hazardous Zone H'),     -- 2
 ('refrigerated', 'Refrigerated Zone R');  -- 3

-- 9. yard_blocks (ids 1-4)
INSERT INTO yard_blocks (zone_id, block_code) VALUES
 (1, 'A1'),  -- 1
 (1, 'A2'),  -- 2
 (2, 'H1'),  -- 3
 (3, 'R1');  -- 4

-- 10. yard_stacks (ids 1-10), max_height uses the default 4
INSERT INTO yard_stacks (block_id, stack_no, container_size_ft) VALUES
 (1, 1, 40),  -- 1
 (1, 2, 40),  -- 2
 (1, 3, 20),  -- 3
 (1, 4, 20),  -- 4
 (2, 1, 40),  -- 5
 (2, 2, 20),  -- 6
 (3, 1, 20),  -- 7  hazardous
 (3, 2, 40),  -- 8  hazardous
 (4, 1, 40),  -- 9  refrigerated
 (4, 2, 20);  -- 10 refrigerated

-- 11. yard_locations: 4 tiers per stack = 40 rows
--     location_id = (stack_id - 1) * 4 + tier_no
INSERT INTO yard_locations (stack_id, tier_no)
SELECT s.stack_id, t.tier_no
FROM yard_stacks s, generate_series(1, s.max_height) AS t(tier_no)
ORDER BY s.stack_id, t.tier_no;

-- 12. stays (ids 1-8)
INSERT INTO stays (container_id, consignment_id, cargo_type, hazard_class, required_temp_c,
                   loaded_weight_kg, gate_in_at, transport_company_id, driver_id, truck_number,
                   gate_in_by, expected_pickup_date, free_days, stay_status, current_location_id,
                   gate_out_at, out_truck_number, out_driver_id, gate_out_by) VALUES
 -- 1: MSCU1234567 first visit, Released
 (1, 6, 'general', NULL, NULL, 18500.00, '2026-10-14 08:30', 1, 1, 'KHI-4821', 2, '2026-10-19', 3,
  'Released', NULL, '2026-10-20 10:45', 'KHI-4821', 1, 2),
 -- 2: hazardous 20 ft, Released
 (2, 7, 'hazardous', '3', NULL, 14200.00, '2026-10-16 09:15', 3, 5, 'KHI-7733', 2, '2026-10-21', 3,
  'Released', NULL, '2026-10-22 13:20', 'KHI-9012', 6, 6),
 -- 3: MSCU1234567 second visit, In Yard at location 1 (stack 1, tier 1)
 (1, 1, 'general', NULL, NULL, 21000.00, '2026-11-05 10:00', 1, 2, 'KHI-5510', 2, '2026-11-12', 3,
  'In Yard', 1, NULL, NULL, NULL, NULL),
 -- 4: In Yard at location 2 (stack 1, tier 2), sits on top of stay 3
 (3, 2, 'general', NULL, NULL, 16800.00, '2026-11-09 10:05', 2, 3, 'KHI-3345', 6, '2026-11-24', 3,
  'In Yard', 2, NULL, NULL, NULL, NULL),
 -- 5: hazardous 20 ft, In Yard at location 25 (stack 7, tier 1)
 (4, 3, 'hazardous', '8', NULL, 9800.00, '2026-11-07 14:20', 3, 5, 'KHI-6021', 2, '2026-11-22', 3,
  'In Yard', 25, NULL, NULL, NULL, NULL),
 -- 6: refrigerated 40 ft, In Yard at location 33 (stack 9, tier 1)
 (5, 4, 'refrigerated', NULL, -18.0, 19500.00, '2026-11-10 09:40', 4, 7, 'KHI-2290', 6, '2026-11-19', 3,
  'In Yard', 33, NULL, NULL, NULL, NULL),
 -- 7: just arrived, waiting for a location
 (6, 5, 'general', NULL, NULL, 7400.00, '2026-11-12 13:05', 5, 8, 'KHI-8870', 2, '2026-11-25', 3,
  'Awaiting Location', NULL, NULL, NULL, NULL, NULL),
 -- 8: Released, was at location 17 (stack 5, tier 1)
 (7, 2, 'general', NULL, NULL, 22300.00, '2026-11-07 16:45', 1, 1, 'KHI-1204', 2, '2026-11-10', 3,
  'Released', NULL, '2026-11-10 12:10', 'KHI-6677', 2, 2);

-- 13. customs_records (ids 1-16). First Pending row is written at gate-in by the gate officer.
INSERT INTO customs_records (stay_id, status, changed_at, changed_by, clearance_date, clearance_ref_no, reason) VALUES
 (1, 'Pending', '2026-10-14 08:30', 2, NULL, NULL, NULL),
 (1, 'Cleared', '2026-10-16 10:00', 4, '2026-10-16', 'CUS-2610-0001', NULL),
 (2, 'Pending', '2026-10-16 09:15', 2, NULL, NULL, NULL),
 (2, 'Cleared', '2026-10-18 11:30', 4, '2026-10-18', 'CUS-2610-0002', NULL),
 -- stay 3: full history Pending -> Cleared -> On Hold -> Cleared
 (3, 'Pending', '2026-11-05 10:00', 2, NULL, NULL, NULL),
 (3, 'Cleared', '2026-11-06 10:20', 4, '2026-11-06', 'CUS-2611-0001', NULL),
 (3, 'On Hold','2026-11-09 09:00', 4, NULL, NULL, 'Inspection hold: invoice value mismatch'),
 (3, 'Cleared', '2026-11-11 15:30', 4, '2026-11-11', 'CUS-2611-0005', NULL),
 (4, 'Pending', '2026-11-09 10:05', 2, NULL, NULL, NULL),
 (4, 'Cleared', '2026-11-10 12:00', 4, '2026-11-10', 'CUS-2611-0003', NULL),
 (5, 'Pending', '2026-11-07 14:20', 2, NULL, NULL, NULL),   -- still Pending
 (6, 'Pending', '2026-11-10 09:40', 6, NULL, NULL, NULL),
 (6, 'Cleared', '2026-11-11 14:00', 4, '2026-11-11', 'CUS-2611-0004', NULL),
 (7, 'Pending', '2026-11-12 13:05', 2, NULL, NULL, NULL),
 (8, 'Pending', '2026-11-07 16:45', 2, NULL, NULL, NULL),
 (8, 'Cleared', '2026-11-08 11:15', 4, '2026-11-08', 'CUS-2611-0002', NULL);

-- 14. movements (ids 1-11)
INSERT INTO movements (stay_id, movement_type, from_location_id, to_location_id, suggested_location_id,
                       caused_by_stay_id, moved_at, reason, moved_by) VALUES
 (1, 'Placement',  NULL, 5,  5,  NULL, '2026-10-14 09:10', NULL, 3),
 (1, 'Gate-out',   5,  NULL, NULL, NULL, '2026-10-20 10:45', 'Released to truck KHI-4821', 2),
 (2, 'Placement',  NULL, 25, 25, NULL, '2026-10-16 09:50', NULL, 3),
 (2, 'Gate-out',   25, NULL, NULL, NULL, '2026-10-22 13:20', 'Released to truck KHI-9012', 6),
 -- override: system suggested location 5, supervisor chose location 1 (PLC-5)
 (3, 'Placement',  NULL, 1,  5,  NULL, '2026-11-05 10:40', 'Supervisor kept it near the gate', 3),
 (5, 'Placement',  NULL, 25, 25, NULL, '2026-11-07 15:00', NULL, 3),
 (8, 'Placement',  NULL, 17, 17, NULL, '2026-11-07 17:10', NULL, 3),
 (4, 'Placement',  NULL, 18, 18, NULL, '2026-11-09 10:40', NULL, 3),
 (6, 'Placement',  NULL, 33, 33, NULL, '2026-11-10 10:15', NULL, 3),
 -- extra move: stay 4 was above stay 8, so it was relocated before stay 8 left (MOV-2, PLC-7)
 (4, 'Relocation', 18, 2,  2,  8,    '2026-11-10 11:40', 'Moved to release container TCNU5566778', 3),
 (8, 'Gate-out',   17, NULL, NULL, NULL, '2026-11-10 12:10', 'Released to truck KHI-6677', 2);

-- 15. time_slots (ids 1-7)
INSERT INTO time_slots (slot_date, start_time, end_time, max_trucks) VALUES
 ('2026-10-19', '10:00', '11:00', 10),  -- 1
 ('2026-10-20', '10:00', '11:00', 10),  -- 2
 ('2026-10-22', '13:00', '14:00', 10),  -- 3
 ('2026-11-10', '12:00', '13:00', 10),  -- 4
 ('2026-11-19', '15:00', '16:00', 10),  -- 5
 ('2026-11-20', '09:00', '10:00', 10),  -- 6
 ('2026-11-21', '10:00', '11:00', 10);  -- 7

-- 16. appointments (ids 1-7)
INSERT INTO appointments (stay_id, time_slot_id, transport_company_id, driver_id, truck_number,
                          status, booked_by, created_at, cancelled_at) VALUES
 (1, 1, 1, 1, 'KHI-4821', 'No-Show',   2, '2026-10-15 10:00', NULL),                 -- APT-8
 (1, 2, 1, 1, 'KHI-4821', 'Completed', 2, '2026-10-19 12:00', NULL),
 (2, 3, 3, 6, 'KHI-9012', 'Completed', 2, '2026-10-20 09:30', NULL),
 (8, 4, 1, 2, 'KHI-6677', 'Completed', 2, '2026-11-08 09:00', NULL),
 (6, 5, 4, 7, 'KHI-3150', 'Booked',    6, '2026-11-17 14:00', NULL),
 (3, 7, 1, 2, 'KHI-5510', 'Booked',    2, '2026-11-18 11:00', NULL),
 (5, 6, 3, 5, 'KHI-6021', 'Cancelled', 2, '2026-11-15 10:00', '2026-11-18 16:00');   -- APT-7

-- 17. tariffs (ids 1-7), PKR per day
INSERT INTO tariffs (container_size_ft, cargo_type, daily_rate, effective_from) VALUES
 (20, 'general',      1500.00, '2026-01-01'),  -- 1
 (20, 'hazardous',    3000.00, '2026-01-01'),  -- 2
 (20, 'refrigerated', 3500.00, '2026-01-01'),  -- 3
 (40, 'general',      2500.00, '2026-01-01'),  -- 4
 (40, 'hazardous',    5000.00, '2026-01-01'),  -- 5
 (40, 'refrigerated', 5500.00, '2026-01-01'),  -- 6
 (40, 'general',      2800.00, '2026-11-01');  -- 7 newer rate

-- 18. invoices (ids 1-4)
--   stay 1: 14-Oct to 20-Oct = 7 days, minus 3 free = 4 days x 2500 = 10000
--   stay 2: 16-Oct to 22-Oct = 7 days, minus 3 free = 4 days x 3000 = 12000
--           (first invoice dated 21-Oct was cancelled when release moved to 22-Oct)
--   stay 8: 07-Nov to 10-Nov = 4 days, minus 3 free = 1 day x 2800 = 2800 (tariff 7 valid on gate-out date)
INSERT INTO invoices (invoice_no, stay_id, tariff_id, invoice_date, chargeable_days, amount, status, created_by) VALUES
 ('INV-2610-0001', 1, 4, '2026-10-20', 4, 10000.00, 'Paid',      5),  -- 1
 ('INV-2610-0002', 2, 2, '2026-10-21', 3,  9000.00, 'Cancelled', 5),  -- 2
 ('INV-2610-0003', 2, 2, '2026-10-22', 4, 12000.00, 'Paid',      5),  -- 3
 ('INV-2611-0001', 8, 7, '2026-11-10', 1,  2800.00, 'Paid',      5);  -- 4

-- 19. payments (ids 1-5): invoices 1 and 3 are paid in two parts
INSERT INTO payments (invoice_id, amount, method, payment_date, reference_no, received_by) VALUES
 (1,  6000.00, 'bank_transfer', '2026-10-20', 'BT-88231',    5),
 (1,  4000.00, 'cash',          '2026-10-20', 'RCPT-0998',   5),
 (3,  5000.00, 'cash',          '2026-10-22', 'RCPT-1001',   5),
 (3,  7000.00, 'cheque',        '2026-10-22', 'CHQ-450921',  5),
 (4,  2800.00, 'cash',          '2026-11-10', 'RCPT-1002',   5);


