-- database/set_passwords.sql
-- Gives the 6 demo users a real password WITHOUT wiping any data.
-- Password for every user: Port@2026 (bcrypt hashes). Run once after schema.sql + seed.sql.

UPDATE users SET password_hash = '$2b$12$wPgre8.8PqhfkWMz4QpLmu2DcaYv1RWcq1LhLVpqgVuklx5ZGA2M6' WHERE login_name = 'admin_ali';
UPDATE users SET password_hash = '$2b$12$vvHJn4p/8Ge70bxRBKgrteBP9WyTsyRc48raLl95GmSKjFhds4UNO' WHERE login_name = 'gate_bilal';
UPDATE users SET password_hash = '$2b$12$d8EbRqctT9ykcun/F/a9MeZh8kTOM0/gjOaVSSVvubc3vLD7QCrQS' WHERE login_name = 'yard_sana';
UPDATE users SET password_hash = '$2b$12$C2lWi6T9xCS1JldyvafDZOv/RI7xjyuKkc9ogzAli2qzx1bRHLgri' WHERE login_name = 'docs_hina';
UPDATE users SET password_hash = '$2b$12$wmSTlFSVN9HKtRyk2AzaLeMmciVCgSX9oey994d6hF7KV0HJUbTki' WHERE login_name = 'bill_kamran';
UPDATE users SET password_hash = '$2b$12$vpv8yOWyWiz4gFANwe3Nouswx6AXtiHFX0CM6ITIU4uuFpsv/86OO' WHERE login_name = 'gate_zara';
