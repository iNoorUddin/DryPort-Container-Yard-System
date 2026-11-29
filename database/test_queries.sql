-- database/test_queries.sql
-- Run the queries one by one in psql or pgAdmin and compare with "Expect".

-- Q1. Row count of every main table.
-- Expect: users 6, containers 7, stays 8, movements 11, appointments 7, invoices 4, payments 5, yard_locations 40
SELECT 'users' AS tbl, COUNT(*) FROM users UNION ALL
SELECT 'containers', COUNT(*) FROM containers UNION ALL
SELECT 'stays', COUNT(*) FROM stays UNION ALL
SELECT 'movements', COUNT(*) FROM movements UNION ALL
SELECT 'appointments', COUNT(*) FROM appointments UNION ALL
SELECT 'invoices', COUNT(*) FROM invoices UNION ALL
SELECT 'payments', COUNT(*) FROM payments UNION ALL
SELECT 'yard_locations', COUNT(*) FROM yard_locations;

-- Q2. Containers in the yard now and where they are (joins 8 tables) - RPT-1.
-- Expect 4 rows: MSCU1234567 (A1 stack 1 tier 1), TGHU2468135 (A1 stack 1 tier 2),
--                CMAU1357924 (H1), HLCU9876543 (R1)
SELECT c.container_no, c.size_ft, st.cargo_type, cu.name AS customer,
       z.name AS zone, b.block_code, s.stack_no, l.tier_no
FROM stays st
JOIN containers     c  ON c.container_id    = st.container_id
JOIN consignments   cg ON cg.consignment_id = st.consignment_id
JOIN customers      cu ON cu.customer_id    = cg.customer_id
JOIN yard_locations l  ON l.location_id     = st.current_location_id
JOIN yard_stacks    s  ON s.stack_id        = l.stack_id
JOIN yard_blocks    b  ON b.block_id        = s.block_id
JOIN yard_zones     z  ON z.zone_id         = b.zone_id
WHERE st.stay_status = 'In Yard'
ORDER BY z.name, b.block_code, s.stack_no, l.tier_no;

-- Q3. Containers with more than one stay - CNT-5.
-- Expect: MSCU1234567 with 2 stays
SELECT c.container_no, COUNT(*) AS stays_count
FROM containers c
JOIN stays st ON st.container_id = c.container_id
GROUP BY c.container_no
HAVING COUNT(*) > 1;

-- Q4. Current customs status of each open stay (latest row) and number of changes - CUS-4, RPT-4.
-- Expect: MSCU1234567 Cleared with 4 changes; CMAU1357924 Pending with 1
SELECT c.container_no, cur.status AS current_status, cur.changes
FROM (
    SELECT DISTINCT ON (cr.stay_id)
           cr.stay_id, cr.status,
           COUNT(*) OVER (PARTITION BY cr.stay_id) AS changes
    FROM customs_records cr
    ORDER BY cr.stay_id, cr.changed_at DESC, cr.customs_record_id DESC
) cur
JOIN stays st      ON st.stay_id = cur.stay_id
JOIN containers c  ON c.container_id = st.container_id
WHERE st.stay_status <> 'Released'
ORDER BY c.container_no;

-- Q5. Extra moves needed to take out each container in the yard (containers above it) - RPT-6.
-- Expect: MSCU1234567 = 1 (TGHU2468135 is on top), all others 0
SELECT c.container_no, COUNT(above.stay_id) AS extra_moves_needed
FROM stays st
JOIN containers     c  ON c.container_id = st.container_id
JOIN yard_locations l  ON l.location_id  = st.current_location_id
LEFT JOIN yard_locations l2    ON l2.stack_id = l.stack_id AND l2.tier_no > l.tier_no
LEFT JOIN stays          above ON above.current_location_id = l2.location_id
WHERE st.stay_status = 'In Yard'
GROUP BY c.container_no
ORDER BY c.container_no;

-- Q6. Stay days and chargeable days for containers not yet released (today's date) - CHG-2, RPT-3.
SELECT c.container_no, st.stay_status,
       (CURRENT_DATE - st.gate_in_at::date) + 1 AS stay_days,
       GREATEST((CURRENT_DATE - st.gate_in_at::date) + 1 - st.free_days, 0) AS chargeable_days
FROM stays st
JOIN containers c ON c.container_id = st.container_id
WHERE st.stay_status <> 'Released'
ORDER BY chargeable_days DESC;

-- Q7. Invoices against payments - BIL-5.
-- Expect: 0001 -> 10000 paid in 2 payments; 0002 Cancelled, 0 paid; 0003 -> 12000 in 2; 0011 -> 2800 in 1
SELECT i.invoice_no, i.status, i.amount,
       COALESCE(SUM(p.amount), 0) AS total_paid,
       COUNT(p.payment_id)        AS payments_count
FROM invoices i
LEFT JOIN payments p ON p.invoice_id = i.invoice_id
GROUP BY i.invoice_id, i.invoice_no, i.status, i.amount
ORDER BY i.invoice_no;

-- Q8. Supervisor overrides (suggested location <> chosen location) - PLC-5, RPT-19.
-- Expect 1 row: stay 3, suggested 5, chosen 1
SELECT m.stay_id, m.suggested_location_id, m.to_location_id, m.reason
FROM movements m
WHERE m.suggested_location_id IS NOT NULL
  AND m.suggested_location_id <> m.to_location_id;

-- ---------------------------------------------------------------
-- BAD DATA TESTS: each statement below should FAIL with an error.
-- ---------------------------------------------------------------
-- F1 (CNT-1): wrong container number format
INSERT INTO containers (container_no, size_ft) VALUES ('ABC1234567', 20);
-- F2 (YRD-4): two containers in one location (location 1 already holds stay 3)
UPDATE stays SET current_location_id = 1 WHERE stay_id = 4;
-- F3 (MOV-3): movements cannot be edited
UPDATE movements SET reason = 'edited' WHERE movement_id = 1;
-- F4 (OUT-3): Released needs a gate-out time (and no location)
UPDATE stays SET stay_status = 'Released' WHERE stay_id = 3;
-- F5 (APT-4): second active appointment for the same stay
INSERT INTO appointments (stay_id, time_slot_id, transport_company_id, driver_id, truck_number, status, booked_by)
VALUES (3, 6, 1, 2, 'KHI-5510', 'Booked', 2);