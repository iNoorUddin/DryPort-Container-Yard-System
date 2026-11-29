-- database/schema.sql
-- Dry Port Container Yard System. Works on PostgreSQL 11 or newer.
-- Run order: schema.sql, then seed.sql.
-- Rule codes (CNT-5, BIL-4 ...) come from Project_Rules_List.docx.

-- =====================================================================
-- 1. users
-- =====================================================================
CREATE TABLE users (
    user_id        SERIAL PRIMARY KEY,
    login_name     VARCHAR(50)  NOT NULL UNIQUE,            -- USR-1, DAT-2
    password_hash  VARCHAR(255) NOT NULL,                   -- never store plain passwords
    full_name      VARCHAR(100) NOT NULL,                   -- DAT-3
    role           VARCHAR(30)  NOT NULL,                   -- USR-1: exactly one role
    is_active      BOOLEAN      NOT NULL DEFAULT TRUE,      -- USR-4: deactivate, never delete
    created_at     TIMESTAMP    NOT NULL DEFAULT now(),
    CONSTRAINT chk_users_role CHECK (role IN
        ('admin','gate_officer','yard_supervisor','documentation_clerk','billing_clerk'))  -- USR-2
);

-- =====================================================================
-- 2. settings (Admin can change these)
-- =====================================================================
CREATE TABLE settings (
    setting_key    VARCHAR(50)  PRIMARY KEY,
    setting_value  VARCHAR(100) NOT NULL,
    description    VARCHAR(200),
    updated_by     INT REFERENCES users(user_id)
                       ON DELETE SET NULL,   -- optional link; the setting must survive if a user row is ever removed
    updated_at     TIMESTAMP    NOT NULL DEFAULT now()
);

-- 3. customers

CREATE TABLE customers (
    customer_id    SERIAL PRIMARY KEY,
    customer_code  VARCHAR(20)  NOT NULL UNIQUE,            -- CST-1, DAT-2
    name           VARCHAR(100) NOT NULL,                   -- CST-1
    customer_type  VARCHAR(20)  NOT NULL,
    phone          VARCHAR(20)  NOT NULL,                   -- CST-1 contact details
    email          VARCHAR(100),
    address        VARCHAR(200),
    is_active      BOOLEAN      NOT NULL DEFAULT TRUE,      -- CST-4: mark inactive, do not delete
    CONSTRAINT chk_customers_type CHECK (customer_type IN ('importer','shipping_line'))  -- CST-1
);

-- =====================================================================
-- 4. consignments
-- =====================================================================
CREATE TABLE consignments (
    consignment_id       SERIAL PRIMARY KEY,
    bill_of_lading_no    VARCHAR(30)  NOT NULL UNIQUE,      -- CST-2, DAT-2
    customer_id          INT NOT NULL REFERENCES customers(customer_id)
                             ON DELETE RESTRICT,            -- CST-4: customer with consignments cannot be deleted
    vessel_name          VARCHAR(100) NOT NULL,             -- CST-2 vessel voyage
    voyage_no            VARCHAR(30)  NOT NULL,
    vessel_arrival_date  DATE
);

-- =====================================================================
-- 5. containers (the physical box)
-- =====================================================================
CREATE TABLE containers (
    container_id  SERIAL PRIMARY KEY,
    container_no  CHAR(11) NOT NULL UNIQUE,                 -- CNT-1, DAT-2
    size_ft       INT      NOT NULL,
    CONSTRAINT chk_containers_no_format CHECK (container_no ~ '^[A-Z]{4}[0-9]{7}$'),  -- CNT-1: 4 letters + 7 digits
    CONSTRAINT chk_containers_size CHECK (size_ft IN (20, 40))                        -- CNT-2
);

-- =====================================================================
-- 6. transport_companies
-- =====================================================================
CREATE TABLE transport_companies (
    transport_company_id  SERIAL PRIMARY KEY,
    name       VARCHAR(100) NOT NULL UNIQUE,
    phone      VARCHAR(20),
    is_active  BOOLEAN NOT NULL DEFAULT TRUE                -- DAT-1: inactive, not deleted
);

-- =====================================================================
-- 7. drivers
-- =====================================================================
CREATE TABLE drivers (
    driver_id             SERIAL PRIMARY KEY,
    transport_company_id  INT NOT NULL REFERENCES transport_companies(transport_company_id)
                              ON DELETE RESTRICT,           -- driver history must stay
    full_name   VARCHAR(100) NOT NULL,
    phone       VARCHAR(20),
    license_no  VARCHAR(30),
    is_active   BOOLEAN NOT NULL DEFAULT TRUE
);

-- =====================================================================
-- 8. yard_zones
-- =====================================================================
CREATE TABLE yard_zones (
    zone_id    SERIAL PRIMARY KEY,
    zone_type  VARCHAR(20) NOT NULL,
    name       VARCHAR(50) NOT NULL UNIQUE,
    CONSTRAINT chk_yard_zones_type CHECK (zone_type IN ('general','hazardous','refrigerated'))  -- YRD-1
);

-- =====================================================================
-- 9. yard_blocks
-- =====================================================================
CREATE TABLE yard_blocks (
    block_id    SERIAL PRIMARY KEY,
    zone_id     INT NOT NULL REFERENCES yard_zones(zone_id)
                    ON DELETE CASCADE,                      -- layout part: goes with its zone (blocked if any container used it)
    block_code  VARCHAR(10) NOT NULL,
    CONSTRAINT uq_yard_blocks_zone_code UNIQUE (zone_id, block_code)   -- YRD-2
);

-- =====================================================================
-- 10. yard_stacks
-- =====================================================================
CREATE TABLE yard_stacks (
    stack_id           SERIAL PRIMARY KEY,
    block_id           INT NOT NULL REFERENCES yard_blocks(block_id)
                           ON DELETE CASCADE,               -- layout part: goes with its block
    stack_no           INT NOT NULL,
    container_size_ft  INT NOT NULL,
    max_height         INT NOT NULL DEFAULT 4,              -- YRD-3 (assumed 4 tiers)
    CONSTRAINT uq_yard_stacks_block_no UNIQUE (block_id, stack_no),        -- YRD-2
    CONSTRAINT chk_yard_stacks_size   CHECK (container_size_ft IN (20, 40)),  -- YRD-3: one size per stack
    CONSTRAINT chk_yard_stacks_height CHECK (max_height > 0)                  -- YRD-3
);

-- =====================================================================
-- 11. yard_locations (one tier of one stack)
-- =====================================================================
CREATE TABLE yard_locations (
    location_id  SERIAL PRIMARY KEY,
    stack_id     INT NOT NULL REFERENCES yard_stacks(stack_id)
                     ON DELETE CASCADE,                     -- layout part: goes with its stack
    tier_no      INT NOT NULL,
    CONSTRAINT uq_yard_locations_stack_tier UNIQUE (stack_id, tier_no),    -- YRD-2: location = stack + tier
    CONSTRAINT chk_yard_locations_tier CHECK (tier_no >= 1)                -- YRD-2 (tier <= max_height: backend)
);

-- =====================================================================
-- 12. stays (one visit of a container: gate-in to gate-out)
-- =====================================================================
CREATE TABLE stays (
    stay_id               SERIAL PRIMARY KEY,
    container_id          INT NOT NULL REFERENCES containers(container_id)
                              ON DELETE RESTRICT,           -- history must stay (DAT-1)
    consignment_id        INT NOT NULL REFERENCES consignments(consignment_id)
                              ON DELETE RESTRICT,           -- CST-3: a stay belongs to one consignment
    cargo_type            VARCHAR(20)  NOT NULL,
    hazard_class          VARCHAR(10),
    required_temp_c       NUMERIC(5,1),
    loaded_weight_kg      NUMERIC(10,2) NOT NULL,
    gate_in_at            TIMESTAMP NOT NULL DEFAULT now(), -- GIN-1
    transport_company_id  INT NOT NULL REFERENCES transport_companies(transport_company_id)
                              ON DELETE RESTRICT,           -- GIN-1
    driver_id             INT NOT NULL REFERENCES drivers(driver_id)
                              ON DELETE RESTRICT,           -- GIN-1
    truck_number          VARCHAR(20) NOT NULL,             -- GIN-1
    gate_in_by            INT NOT NULL REFERENCES users(user_id)
                              ON DELETE RESTRICT,           -- GIN-1, USR-5
    expected_pickup_date  DATE,                             -- GIN-3 (optional, can change later)
    free_days             INT NOT NULL,                     -- CHG-1: copied from settings at gate-in (snapshot)
    stay_status           VARCHAR(20) NOT NULL DEFAULT 'Awaiting Location',   -- GIN-4
    current_location_id   INT UNIQUE REFERENCES yard_locations(location_id)
                              ON DELETE RESTRICT,           -- YRD-4: UNIQUE = one container per location
    gate_out_at           TIMESTAMP,
    out_truck_number      VARCHAR(20),
    out_driver_id         INT REFERENCES drivers(driver_id) ON DELETE RESTRICT,
    gate_out_by           INT REFERENCES users(user_id)     ON DELETE RESTRICT,   -- OUT-3

    CONSTRAINT chk_stays_cargo_type  CHECK (cargo_type IN ('general','hazardous','refrigerated')),   -- CNT-3
    CONSTRAINT chk_stays_hazard      CHECK (cargo_type <> 'hazardous'   OR hazard_class    IS NOT NULL),  -- CNT-3
    CONSTRAINT chk_stays_reefer_temp CHECK (cargo_type <> 'refrigerated' OR required_temp_c IS NOT NULL), -- CNT-3
    CONSTRAINT chk_stays_weight      CHECK (loaded_weight_kg > 0),   -- CNT-4 (max by size: backend)
    CONSTRAINT chk_stays_free_days   CHECK (free_days >= 0),         -- CHG-1
    CONSTRAINT chk_stays_status      CHECK (stay_status IN ('Awaiting Location','In Yard','Released')),  -- GIN-4, section 3
    CONSTRAINT chk_stays_gate_out_time CHECK (gate_out_at IS NULL OR gate_out_at > gate_in_at),  -- OUT-4
    -- Added consistency checks (same rules, no design change):
    CONSTRAINT chk_stays_status_location CHECK ((stay_status = 'In Yard') = (current_location_id IS NOT NULL)),  -- MOV-4, OUT-3
    CONSTRAINT chk_stays_released_gate_out CHECK ((stay_status = 'Released') = (gate_out_at IS NOT NULL))        -- OUT-3
);

-- CNT-5 / GIN-2: a container can have only one open (not Released) stay at a time.
-- A partial index is an index that only covers rows matching a WHERE condition.
CREATE UNIQUE INDEX uq_stays_one_open_per_container
    ON stays (container_id) WHERE stay_status <> 'Released';

-- =====================================================================
-- 13. customs_records (history, never overwritten)
-- =====================================================================
CREATE TABLE customs_records (
    customs_record_id  SERIAL PRIMARY KEY,
    stay_id            INT NOT NULL REFERENCES stays(stay_id) ON DELETE RESTRICT,  -- CUS-4: history stays
    status             VARCHAR(20) NOT NULL,
    changed_at         TIMESTAMP   NOT NULL DEFAULT now(),
    changed_by         INT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,  -- USR-5, CUS-3
    clearance_date     DATE,
    clearance_ref_no   VARCHAR(30) UNIQUE,                  -- CUS-3, DAT-2 (NULLs are allowed many times)
    reason             VARCHAR(200),                        -- CUS-5 (rule itself: backend)
    CONSTRAINT chk_customs_status CHECK (status IN ('Pending','Cleared','On Hold')),   -- CUS-1
    CONSTRAINT chk_customs_cleared_fields CHECK (
        status <> 'Cleared' OR (clearance_date IS NOT NULL AND clearance_ref_no IS NOT NULL))  -- CUS-3
);

-- =====================================================================
-- 14. movements (Placement / Relocation / Gate-out log)
-- =====================================================================
CREATE TABLE movements (
    movement_id           SERIAL PRIMARY KEY,
    stay_id               INT NOT NULL REFERENCES stays(stay_id) ON DELETE RESTRICT,   -- MOV-3: never deleted
    movement_type         VARCHAR(20) NOT NULL,
    from_location_id      INT REFERENCES yard_locations(location_id) ON DELETE RESTRICT,
    to_location_id        INT REFERENCES yard_locations(location_id) ON DELETE RESTRICT,
    suggested_location_id INT REFERENCES yard_locations(location_id) ON DELETE RESTRICT,  -- PLC-5: what the system suggested
    caused_by_stay_id     INT REFERENCES stays(stay_id) ON DELETE RESTRICT,               -- MOV-2: container being dug out
    moved_at              TIMESTAMP NOT NULL DEFAULT now(),
    reason                VARCHAR(200),
    moved_by              INT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,      -- MOV-1, USR-5
    CONSTRAINT chk_movements_type CHECK (movement_type IN ('Placement','Relocation','Gate-out')),  -- section 3
    CONSTRAINT chk_movements_locations CHECK (                                                     -- MOV-1
        (movement_type = 'Placement'  AND from_location_id IS NULL     AND to_location_id IS NOT NULL) OR
        (movement_type = 'Relocation' AND from_location_id IS NOT NULL AND to_location_id IS NOT NULL
                                      AND from_location_id <> to_location_id) OR
        (movement_type = 'Gate-out'   AND from_location_id IS NOT NULL AND to_location_id IS NULL)),
    CONSTRAINT chk_movements_caused_by CHECK (caused_by_stay_id IS NULL OR caused_by_stay_id <> stay_id)  -- MOV-2
);

-- =====================================================================
-- 15. time_slots
-- =====================================================================
CREATE TABLE time_slots (
    time_slot_id  SERIAL PRIMARY KEY,
    slot_date     DATE NOT NULL,
    start_time    TIME NOT NULL,
    end_time      TIME NOT NULL,
    max_trucks    INT  NOT NULL,                            -- APT-2: copied from settings (snapshot)
    CONSTRAINT uq_time_slots_date_start UNIQUE (slot_date, start_time),   -- APT-2: one row per slot
    CONSTRAINT chk_time_slots_times CHECK (end_time > start_time),        -- APT-2
    CONSTRAINT chk_time_slots_max   CHECK (max_trucks > 0)                -- APT-2
);

-- =====================================================================
-- 16. appointments
-- =====================================================================
CREATE TABLE appointments (
    appointment_id        SERIAL PRIMARY KEY,
    stay_id               INT NOT NULL REFERENCES stays(stay_id) ON DELETE RESTRICT,            -- APT-1
    time_slot_id          INT NOT NULL REFERENCES time_slots(time_slot_id) ON DELETE RESTRICT,  -- APT-2
    transport_company_id  INT NOT NULL REFERENCES transport_companies(transport_company_id)
                              ON DELETE RESTRICT,                                               -- APT-6
    driver_id             INT NOT NULL REFERENCES drivers(driver_id) ON DELETE RESTRICT,        -- APT-6
    truck_number          VARCHAR(20) NOT NULL,                                                 -- APT-6
    status                VARCHAR(20) NOT NULL DEFAULT 'Booked',
    booked_by             INT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,            -- APT-1, USR-5
    created_at            TIMESTAMP NOT NULL DEFAULT now(),
    cancelled_at          TIMESTAMP,
    CONSTRAINT chk_appointments_status CHECK (status IN ('Booked','Arrived','Completed','Cancelled','No-Show')),  -- section 3
    CONSTRAINT chk_appointments_cancel CHECK (status <> 'Cancelled' OR cancelled_at IS NOT NULL)                  -- APT-7
);

-- APT-4: only one active appointment (Booked or Arrived) per stay.
CREATE UNIQUE INDEX uq_appointments_one_active_per_stay
    ON appointments (stay_id) WHERE status IN ('Booked','Arrived');

-- =====================================================================
-- 17. tariffs
-- =====================================================================
CREATE TABLE tariffs (
    tariff_id          SERIAL PRIMARY KEY,
    container_size_ft  INT NOT NULL,
    cargo_type         VARCHAR(20) NOT NULL,
    daily_rate         NUMERIC(12,2) NOT NULL,              -- BIL-7: PKR, 2 decimals
    effective_from     DATE NOT NULL,                       -- CHG-3
    CONSTRAINT uq_tariffs_size_cargo_date UNIQUE (container_size_ft, cargo_type, effective_from),  -- CHG-3
    CONSTRAINT chk_tariffs_size  CHECK (container_size_ft IN (20, 40)),                            -- CNT-2
    CONSTRAINT chk_tariffs_cargo CHECK (cargo_type IN ('general','hazardous','refrigerated')),     -- CNT-3
    CONSTRAINT chk_tariffs_rate  CHECK (daily_rate >= 0)                                           -- BIL-7
);

-- =====================================================================
-- 18. invoices
-- =====================================================================
CREATE TABLE invoices (
    invoice_id       SERIAL PRIMARY KEY,
    invoice_no       VARCHAR(30) NOT NULL UNIQUE,           -- BIL-1, DAT-2
    stay_id          INT NOT NULL REFERENCES stays(stay_id)   ON DELETE RESTRICT,   -- BIL-1
    tariff_id        INT NOT NULL REFERENCES tariffs(tariff_id) ON DELETE RESTRICT, -- CHG-3: rate used (snapshot)
    invoice_date     DATE NOT NULL,                         -- BIL-1
    chargeable_days  INT NOT NULL,                          -- CHG-2 (snapshot)
    amount           NUMERIC(12,2) NOT NULL,                -- BIL-1, BIL-7
    status           VARCHAR(20) NOT NULL DEFAULT 'Unpaid',
    created_by       INT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,     -- USR-5
    CONSTRAINT chk_invoices_days   CHECK (chargeable_days >= 0),                    -- CHG-2
    CONSTRAINT chk_invoices_amount CHECK (amount >= 0),                             -- BIL-7
    CONSTRAINT chk_invoices_status CHECK (status IN ('Unpaid','Paid','Cancelled'))  -- section 3
);

-- BIL-2: at most one active (not Cancelled) invoice per stay.
CREATE UNIQUE INDEX uq_invoices_one_active_per_stay
    ON invoices (stay_id) WHERE status <> 'Cancelled';

-- =====================================================================
-- 19. payments
-- =====================================================================
CREATE TABLE payments (
    payment_id    SERIAL PRIMARY KEY,
    invoice_id    INT NOT NULL REFERENCES invoices(invoice_id) ON DELETE RESTRICT,  -- BIL-4, BIL-6
    amount        NUMERIC(12,2) NOT NULL,                   -- BIL-4 (sum <= invoice: backend)
    method        VARCHAR(20) NOT NULL,
    payment_date  DATE NOT NULL,                            -- BIL-4
    reference_no  VARCHAR(50),                              -- BIL-4
    received_by   INT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,  -- BIL-4, USR-5
    CONSTRAINT chk_payments_amount CHECK (amount > 0),      -- BIL-5, BIL-7
    CONSTRAINT chk_payments_method CHECK (method IN ('cash','bank_transfer','cheque'))  -- BIL-4
);

-- =====================================================================
-- INDEXES
-- Postgres indexes PRIMARY KEY and UNIQUE columns by itself (container_no, login_name,
-- invoice_no, bill_of_lading_no, yard_blocks(zone_id,...), yard_stacks(block_id,...),
-- yard_locations(stack_id,...), time_slots(slot_date,...), stays.current_location_id).
-- The rest are added here.
-- =====================================================================
CREATE INDEX idx_consignments_customer   ON consignments (customer_id);
CREATE INDEX idx_drivers_company         ON drivers (transport_company_id);

CREATE INDEX idx_stays_container         ON stays (container_id);              -- container history (CNT-5)
CREATE INDEX idx_stays_consignment       ON stays (consignment_id);
CREATE INDEX idx_stays_status            ON stays (stay_status);               -- "containers in yard now"
CREATE INDEX idx_stays_gate_in_at        ON stays (gate_in_at);                -- RPT-9
CREATE INDEX idx_stays_gate_out_at       ON stays (gate_out_at);               -- RPT-9
CREATE INDEX idx_stays_expected_pickup   ON stays (expected_pickup_date);      -- RPT-5
CREATE INDEX idx_stays_company           ON stays (transport_company_id);
CREATE INDEX idx_stays_driver            ON stays (driver_id);
CREATE INDEX idx_stays_gate_in_by        ON stays (gate_in_by);

CREATE INDEX idx_customs_stay_time       ON customs_records (stay_id, changed_at);  -- latest status of a stay
CREATE INDEX idx_customs_status          ON customs_records (status);               -- RPT-4
CREATE INDEX idx_customs_changed_by      ON customs_records (changed_by);

CREATE INDEX idx_movements_stay_time     ON movements (stay_id, moved_at);          -- RPT-15
CREATE INDEX idx_movements_from          ON movements (from_location_id);
CREATE INDEX idx_movements_to            ON movements (to_location_id);
CREATE INDEX idx_movements_suggested     ON movements (suggested_location_id);
CREATE INDEX idx_movements_caused_by     ON movements (caused_by_stay_id);          -- RPT-7
CREATE INDEX idx_movements_moved_at      ON movements (moved_at);
CREATE INDEX idx_movements_moved_by      ON movements (moved_by);                   -- RPT-17

CREATE INDEX idx_appointments_stay       ON appointments (stay_id);
CREATE INDEX idx_appointments_slot       ON appointments (time_slot_id);            -- count trucks in a slot
CREATE INDEX idx_appointments_status     ON appointments (status);
CREATE INDEX idx_appointments_company    ON appointments (transport_company_id);    -- RPT-14
CREATE INDEX idx_appointments_driver     ON appointments (driver_id);
CREATE INDEX idx_appointments_booked_by  ON appointments (booked_by);

CREATE INDEX idx_invoices_stay           ON invoices (stay_id);
CREATE INDEX idx_invoices_tariff         ON invoices (tariff_id);
CREATE INDEX idx_invoices_status         ON invoices (status);                      -- RPT-13
CREATE INDEX idx_invoices_date           ON invoices (invoice_date);                -- RPT-12
CREATE INDEX idx_invoices_created_by     ON invoices (created_by);

CREATE INDEX idx_payments_invoice        ON payments (invoice_id);
CREATE INDEX idx_payments_date           ON payments (payment_date);
CREATE INDEX idx_payments_received_by    ON payments (received_by);

-- =====================================================================
-- TRIGGERS: records that must never be edited or deleted
-- =====================================================================
CREATE FUNCTION block_update_delete() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION '% on % is not allowed: these records are permanent', TG_OP, TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_movements_permanent        -- MOV-3
    BEFORE UPDATE OR DELETE ON movements
    FOR EACH ROW EXECUTE FUNCTION block_update_delete();

CREATE TRIGGER trg_customs_records_permanent  -- CUS-4
    BEFORE UPDATE OR DELETE ON customs_records
    FOR EACH ROW EXECUTE FUNCTION block_update_delete();

CREATE TRIGGER trg_payments_permanent         -- BIL-6
    BEFORE UPDATE OR DELETE ON payments
    FOR EACH ROW EXECUTE FUNCTION block_update_delete();