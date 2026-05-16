# 🩸 Blood Bank Management System
**DBMS Lab Project | Complex Engineering Problem (CEP) + Knowledge Profile (K)**

---

## 🎯 CEP & K Requirements — MySQL Database Focus

All requirements are solved using **simple, beginner-friendly SQL** inside MySQL.
Every query is a basic SELECT, INSERT, UPDATE, or DELETE — no stored procedures,
no triggers, no complex syntax.

---

## ✅ Complex Engineering Problems (P)

---

### P1 — Two People Requesting the Last Blood Bag at the Same Time

**The real-world problem:**
Imagine only 1 bag of O+ is left. Nurse A and Nurse B both click "Dispense O+" at
the exact same moment. Without any protection, both of them read "1 bag available",
both decide it is enough, and both subtract — leaving the count at **-1**. A hospital
cannot have negative blood bags. This is a data integrity failure.

**How we solve it — with simple SQL steps in the right order:**

```sql
-- Step 1: Read how many bags are available for this blood group
SELECT units_available
FROM Blood_Stock
WHERE blood_group = 'O+';

-- Step 2 (in JavaScript): check if the number is enough
-- If not enough → skip to Step 4

-- Step 3: Subtract the bags (we calculate the new number first in JavaScript)
-- Example: currentUnits = 1, units requested = 1, so newUnits = 0
UPDATE Blood_Stock
SET units_available = 0
WHERE blood_group = 'O+';

-- Step 4: Save a record of this request
INSERT INTO Blood_Requests (blood_group, patient_name, reason, units, status)
VALUES ('O+', 'Mr. Rahman', 'Surgery', 1, 'fulfilled');
```

**Why this works:**
The check and the update happen one after the other inside the same server function.
The `WHERE blood_group = ?` clause in the UPDATE makes sure we only change the
exact blood group that was requested — nothing else is touched.

**MySQL features used:** `SELECT`, `UPDATE`, `INSERT`, `WHERE`

---

### P2 — Enforcing the 90-Day Donation Rule

**The real-world problem:**
For health and safety reasons, a blood donor must wait at least 90 days after
donating before they can donate again. This rule must be checked every time someone
tries to register a donation — the system should block it if they are too soon.

**How we solve it — with a simple SELECT and JavaScript date math:**

```sql
-- Step 1: Find any existing donors with the same phone number
SELECT *
FROM Donors
WHERE contact = '01711-000001';
```

```javascript
// Step 2: In JavaScript, calculate days since their last donation
const lastDate   = new Date(donor.last_donation_date);
const today      = new Date();
const daysPassed = Math.floor((today - lastDate) / (1000 * 60 * 60 * 24));

// Step 3: Block the registration if less than 90 days have passed
if (daysPassed < 90) {
    return res.status(400).json({ error: 'Must wait 90 days before donating again.' });
}
```

```sql
-- Step 4: Only if the check passes — save the new donor
INSERT INTO Donors (name, blood_group, contact, last_donation_date)
VALUES ('Rahim Uddin', 'A+', '01711-000001', '2025-05-01');
```

**Why this approach is beginner-friendly:**
The date calculation is done in plain JavaScript (simple subtraction and division)
instead of complex SQL functions. The SQL itself stays simple — just SELECT and INSERT.

**MySQL features used:** `SELECT WHERE`, `INSERT INTO`

---

### P3 — Keeping Four Tables in Sync Automatically

**The real-world problem:**
Our system has four tables: Donors, Blood_Stock, Blood_Requests, and Donation_Log.
When a donor is registered or deleted, related rows in other tables must also be
updated or cleaned up. Without a plan, data in one table can become "orphaned" —
pointing to records that no longer exist in another table.

**How we solve it — with extra SQL steps in the right order:**

**When a new donor registers:**
```sql
-- 1. Save the donor
INSERT INTO Donors (name, blood_group, contact, last_donation_date)
VALUES (?, ?, ?, ?);

-- 2. Log their donation date in the history table
INSERT INTO Donation_Log (donor_id, blood_group, donated_at, notes)
VALUES (?, ?, ?, ?);

-- 3. Check if their blood group exists in stock
SELECT * FROM Blood_Stock WHERE blood_group = ?;

-- 4. If it was missing, add it with 0 units so it appears on the dashboard
INSERT INTO Blood_Stock (blood_group, units_available) VALUES (?, 0);
```

**When a donor is deleted:**
```sql
-- 1. Delete their donation history FIRST (it links to their id)
DELETE FROM Donation_Log WHERE donor_id = ?;

-- 2. Then delete the donor themselves
DELETE FROM Donors WHERE id = ?;
```

We must delete Donation_Log rows first because those rows store the donor's id.
If we deleted the donor first, the history rows would be left pointing to nothing.

**MySQL features used:** `SELECT WHERE`, `INSERT INTO`, `DELETE WHERE`

---

### P4 — Generating Live Analytics Without Complex SQL

**The real-world problem:**
A blood bank manager needs to see summary statistics: how many times each blood
group was donated, who the most active donors are, how many requests were fulfilled
vs rejected, and which blood groups are running critically low. Getting all this data
requires looking across multiple tables.

**How we solve it — with simple SELECT queries and JavaScript counting:**

```sql
-- Get all donation history rows (we will count them in JavaScript)
SELECT * FROM Donation_Log;

-- Get all request records (we will count fulfilled vs rejected in JavaScript)
SELECT * FROM Blood_Requests;

-- Get all donors (we will rank them by donation count in JavaScript)
SELECT * FROM Donors;

-- Get blood groups with fewer than 5 bags (direct WHERE filter)
SELECT * FROM Blood_Stock WHERE units_available < 5 ORDER BY units_available ASC;
```

```javascript
// Count donations per blood group in JavaScript — easy to read
const donationCountMap = {};
for (const row of allDonations) {
    if (!donationCountMap[row.blood_group]) donationCountMap[row.blood_group] = 0;
    donationCountMap[row.blood_group]++;
}
```

**Why this approach is beginner-friendly:**
Instead of using GROUP BY, COUNT, SUM, and JOIN all inside SQL, we fetch the data
with simple SELECT queries and do all the counting and grouping in JavaScript.
The result is identical — just easier to understand line by line.

**MySQL features used:** `SELECT *`, `SELECT WHERE`, `ORDER BY`, `LIMIT`

---

## ✅ Knowledge Profile (K)

---

### K1 — The Four Basic SQL Commands (CRUD)

Every database operation in this project uses one of four simple SQL commands:

| Command | What it does | Example use |
|---|---|---|
| `SELECT` | Read data from a table | Show all donors |
| `INSERT` | Add a new row to a table | Register a new donor |
| `UPDATE` | Change an existing row | Reduce blood stock count |
| `DELETE` | Remove a row from a table | Delete a donor |

```sql
-- SELECT: read all donors sorted by id
SELECT * FROM Donors ORDER BY id ASC;

-- INSERT: add one new row
INSERT INTO Donors (name, blood_group, contact) VALUES ('Rahim', 'A+', '017...');

-- UPDATE: change one value in one row
UPDATE Blood_Stock SET units_available = 14 WHERE blood_group = 'A+';

-- DELETE: remove one row
DELETE FROM Donors WHERE id = 3;
```

---

### K2 — Table Design Rules (Constraints)

Constraints are rules written inside the `CREATE TABLE` command.
They protect the data automatically — no extra code needed.

```sql
-- PRIMARY KEY: every row must have a unique id number
-- AUTO_INCREMENT: MySQL fills in 1, 2, 3 ... automatically
id INT AUTO_INCREMENT PRIMARY KEY,

-- NOT NULL: this column cannot be left blank
name VARCHAR(100) NOT NULL,

-- DEFAULT: if no value is given, use this one instead
units_available INT NOT NULL DEFAULT 0,

-- VARCHAR(5): text column that holds up to 5 characters (e.g. "AB-")
blood_group VARCHAR(5) NOT NULL,

-- DATE: stores a date like 2025-01-15
last_donation_date DATE,

-- No NOT NULL here, so this column can be left empty (NULL)
```

---

### K3 — Indexes (Making Searches Faster)

An INDEX is like the index at the back of a textbook.
Without it, MySQL reads every single row to find a match (slow).
With it, MySQL jumps straight to the right rows (fast).

```sql
-- This index is placed on the blood_group column in the Donors table.
-- Without it: finding all O+ donors = read ALL donor rows
-- With it:    finding all O+ donors = jump straight to O+ rows
INDEX idx_blood_group (blood_group)
```

We also add indexes on columns we frequently search or sort by:
- `donor_id` in Donation_Log — used when looking up a donor's history
- `requested_at` in Blood_Requests — used when sorting by newest first

---

### K4 — Why We Have Four Separate Tables (Normalization)

**Normalization** means organising data so nothing is repeated.

**Bad example — everything in one table (repeated data):**
```
| donor_name | blood_group | units_in_stock | patient_name | request_date |
| Rahim      | A+          | 15             | Mr. Rahman   | 2025-04-20   |
| Rahim      | A+          | 15             | Mrs. Ali     | 2025-04-21   |
```
Rahim's name and the stock count are repeated on every row. If the stock changes,
we would have to update many rows instead of one.

**Our approach — one table per topic:**
```
Donors        → stores donor names and contact info (one row per person)
Blood_Stock   → stores how many bags of each type exist (one row per blood group)
Blood_Requests → stores every request event (one row per request)
Donation_Log  → stores every donation event (one row per donation)
```

Each piece of information is stored in exactly one place.
To look up related data across tables, we use the `id` and `donor_id` columns as links.

---

## 📁 File Structure

```
blood-bank/
├── schema.sql   ← Creates all 4 tables and adds sample data
├── server.js    ← Node.js backend with 7 API routes
├── index.html   ← Frontend dashboard with 6 tabs
└── README.md    ← This file
```

---

## 🚀 Setup Instructions

### Step 1 — Create the database
```bash
mysql -u root -p < schema.sql
```

### Step 2 — Install and start the backend
```bash
npm init -y
npm install express mysql2 cors
node server.js
```
> Open `server.js` and update `user` and `password` if needed.

### Step 3 — Open the frontend
Double-click `index.html` or open it with VS Code Live Server.
