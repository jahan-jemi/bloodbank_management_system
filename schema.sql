-- ==========================================================
--  BLOOD BANK — DATABASE SETUP
--  Run this file once to create all tables and sample data.
--
--  HOW TO RUN:
--    Open your terminal and type:
--    mysql -u root -p < schema.sql
--    Then type your MySQL password when asked.
-- ==========================================================


-- Create the database (like creating a new folder)
-- IF NOT EXISTS means: skip this line if it already exists
CREATE DATABASE IF NOT EXISTS blood_bank_db;

-- Tell MySQL to use this database from now on
USE blood_bank_db;


-- ==========================================================
--  TABLE 1: Donors
--  Stores one row for every registered blood donor.
--
--  Think of this like an Excel sheet where:
--    - Each COLUMN is one piece of info  (name, phone, etc.)
--    - Each ROW is one person
-- ==========================================================

CREATE TABLE IF NOT EXISTS Donors (

    -- id: MySQL fills this in automatically as 1, 2, 3, 4 ...
    -- PRIMARY KEY means every donor must have a unique id number
    id   INT AUTO_INCREMENT PRIMARY KEY,

    -- VARCHAR(100) = a text box that can hold up to 100 characters
    -- NOT NULL     = this box cannot be left blank
    name               VARCHAR(100) NOT NULL,
    blood_group        VARCHAR(5)   NOT NULL,
    contact            VARCHAR(15)  NOT NULL,

    -- DATE stores a date like:  2025-01-15
    -- This column CAN be empty (no NOT NULL) because a brand new
    -- donor may have never donated before
    last_donation_date DATE
);


-- ==========================================================
--  TABLE 2: Blood_Stock
--  Tracks how many blood bags of each type are available.
--
--  One row per blood group:
--    A+  →  15 bags
--    O+  →  20 bags
--    B-  →   2 bags
--    ... and so on
-- ==========================================================

CREATE TABLE IF NOT EXISTS Blood_Stock (

    -- blood_group is the PRIMARY KEY here because each blood type
    -- can only appear ONCE. There should never be two rows for "O+".
    blood_group     VARCHAR(5) PRIMARY KEY,

    -- How many bags are currently in the fridge
    -- DEFAULT 0 means it starts at zero if we don't give a number
    units_available INT NOT NULL DEFAULT 0
);


-- ==========================================================
--  TABLE 3: Blood_Requests
--  Every time blood is given to a patient — or a request fails
--  because stock ran out — we save a record in this table.
--  This gives us a full history to look back at.
-- ==========================================================

CREATE TABLE IF NOT EXISTS Blood_Requests (

    id           INT AUTO_INCREMENT PRIMARY KEY,
    patient_name VARCHAR(100) NOT NULL,
    blood_group  VARCHAR(5)   NOT NULL,
    reason       VARCHAR(255),              -- optional note e.g. "Surgery"
    units        INT NOT NULL DEFAULT 1,   -- how many bags were asked for

    -- This column can only hold the word "fulfilled" or "rejected"
    -- Nothing else is allowed
    status       VARCHAR(10) NOT NULL DEFAULT 'fulfilled',

    -- MySQL fills in the exact date and time automatically
    -- when a new row is added. We never have to type it ourselves.
    requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);


-- ==========================================================
--  TABLE 4: Donation_Log
--  Records every individual donation event.
--
--  We need this because the Donors table only stores the LATEST
--  donation date. If Rahim donates 5 times, we want to keep all
--  5 dates — not just the most recent one.
--
--  donor_id links this table back to the Donors table.
--  donor_id 1 means "this donation was made by the donor whose id is 1"
-- ==========================================================

CREATE TABLE IF NOT EXISTS Donation_Log (

    id          INT AUTO_INCREMENT PRIMARY KEY,
    donor_id    INT          NOT NULL,   -- links to Donors.id
    blood_group VARCHAR(5)   NOT NULL,
    donated_at  DATE         NOT NULL,
    notes       VARCHAR(255)             -- optional note e.g. "Camp donation"
);


-- ==========================================================
--  SAMPLE DATA
--  Adds starting data so the dashboard has something to show.
-- ==========================================================

-- Add blood stock for all 8 blood types
INSERT INTO Blood_Stock (blood_group, units_available) VALUES
    ('A+',  15),
    ('A-',   4),
    ('B+',  10),
    ('B-',   2),
    ('O+',  20),
    ('O-',   3),
    ('AB+',  8),
    ('AB-',  1);

-- Add 7 sample donors
INSERT INTO Donors (name, blood_group, contact, last_donation_date) VALUES
    ('Rahim Uddin',   'A+',  '01711-000001', '2025-01-15'),
    ('Fatema Begum',  'B+',  '01811-000002', '2024-11-20'),
    ('Karim Hossain', 'O+',  '01611-000003', '2025-03-05'),
    ('Nusrat Jahan',  'AB-', '01911-000004', '2024-09-30'),
    ('Arif Islam',    'A+',  '01711-000005', '2025-02-18'),
    ('Salma Khanam',  'B-',  '01511-000006', '2024-08-10'),
    ('Tariq Hasan',   'O-',  '01311-000007', '2025-04-01');

-- Add donation history
-- donor_id 1 = Rahim (donated twice), donor_id 3 = Karim (donated twice)
INSERT INTO Donation_Log (donor_id, blood_group, donated_at, notes) VALUES
    (1, 'A+',  '2025-01-15', 'Regular camp donation'),
    (2, 'B+',  '2024-11-20', 'Hospital drive'),
    (3, 'O+',  '2025-03-05', 'Emergency request'),
    (4, 'AB-', '2024-09-30', 'Regular camp donation'),
    (5, 'A+',  '2025-02-18', 'Voluntary'),
    (1, 'A+',  '2024-07-10', 'Previous donation'),
    (3, 'O+',  '2024-06-20', 'Previous donation');

-- Add sample blood request history
INSERT INTO Blood_Requests (blood_group, patient_name, reason, units, status, requested_at) VALUES
    ('A+',  'Mr. Rahman',    'Surgery',          1, 'fulfilled', '2025-04-20 10:30:00'),
    ('O+',  'Mrs. Hossain',  'Emergency trauma', 2, 'fulfilled', '2025-04-21 14:00:00'),
    ('B-',  'Mr. Chowdhury', 'Chemotherapy',     1, 'rejected',  '2025-04-22 09:15:00'),
    ('AB-', 'Miss Sultana',  'Anemia treatment', 1, 'fulfilled', '2025-04-23 16:45:00');
