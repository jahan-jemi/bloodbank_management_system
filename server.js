// ==========================================================
//  BLOOD BANK — BACKEND SERVER
//  Run with:      node server.js
//  Install first: npm install express mysql2 cors
// ==========================================================

const express = require('express');
const mysql   = require('mysql2');
const cors    = require('cors');

const app  = express();
const PORT = 3000;

app.use(express.json());
app.use(cors());


// ==========================================================
//  DATABASE CONNECTION
//  Update "user" and "password" to match your MySQL setup.
// ==========================================================
const db = mysql.createConnection({
    host:     'localhost',
    user:     'root',   // ← your MySQL username
    password: '',       // ← your MySQL password
    database: 'blood_bank_db'
});

// Connect and show a message in the terminal
db.connect((err) => {
    if (err) {
        console.error('❌  Could not connect to database:', err.message);
        return;
    }
    console.log('✅  Connected to MySQL database');
});

// This wraps db so we can use "await" instead of callbacks
const dbQuery = (sql, values = []) => {
    return new Promise((resolve, reject) => {
        db.query(sql, values, (err, results) => {
            if (err) reject(err);
            else resolve(results);
        });
    });
};


// ==========================================================
//  ROUTE 1 — GET /donors
//  Fetch all donors from the database.
//
//  The eligibility check (90-day rule) is done in JavaScript
//  after we get the rows — much easier to read than doing
//  it all inside the SQL query.
//
//  SQL used:
//    SELECT * FROM Donors ORDER BY id ASC
//    → Read every column from every row in Donors
//    → Sort them so the first registered donor appears first
// ==========================================================
app.get('/donors', async (req, res) => {
    try {

        // Simple: just fetch every donor, sorted by id (oldest first)
        const donors = await dbQuery('SELECT * FROM Donors ORDER BY id ASC');

        // Now loop through each donor in JavaScript and figure out
        // whether they are allowed to donate again (90-day rule).
        // This is easier to understand than doing it inside SQL.
        const today = new Date();

        const donorsWithEligibility = donors.map((donor) => {

            // If they have no donation date, they can definitely donate
            if (!donor.last_donation_date) {
                return { ...donor, eligibility_status: 'Eligible' };
            }

            // Calculate how many days have passed since their last donation
            const lastDate   = new Date(donor.last_donation_date);
            const diffMs     = today - lastDate;              // difference in milliseconds
            const daysPassed = Math.floor(diffMs / (1000 * 60 * 60 * 24)); // convert to days

            // If 90 or more days have passed → eligible
            if (daysPassed >= 90) {
                return { ...donor, eligibility_status: 'Eligible' };
            }

            // Otherwise → show how many more days they need to wait
            const daysLeft = 90 - daysPassed;
            return { ...donor, eligibility_status: `Wait ${daysLeft} more days` };
        });

        res.json(donorsWithEligibility);

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to fetch donors.' });
    }
});


// ==========================================================
//  ROUTE 2 — POST /add-donor
//  Save a new donor to the database.
//  Expects JSON body: { name, blood_group, contact, last_donation_date }
//
//  Three steps:
//    Step 1 → Check the 90-day rule in JavaScript (not in SQL)
//    Step 2 → INSERT the new donor row
//    Step 3 → If this blood group is brand new, add it to stock
//
//  SQL used:
//    SELECT * FROM Donors WHERE contact = ?
//    → Find any existing donor with the same phone number
//
//    INSERT INTO Donors (...) VALUES (?, ?, ?, ?)
//    → Add one new row to the Donors table
//
//    INSERT INTO Donation_Log (...) VALUES (?, ?, ?, ?)
//    → Record this donation in the history log
//
//    SELECT * FROM Blood_Stock WHERE blood_group = ?
//    → Check if this blood group already exists in stock
//
//    INSERT INTO Blood_Stock (...) VALUES (?, ?)
//    → Add it to stock with 0 units if it was missing
// ==========================================================
app.post('/add-donor', async (req, res) => {
    const { name, blood_group, contact, last_donation_date } = req.body;

    if (!name || !blood_group || !contact) {
        return res.status(400).json({ error: 'Name, blood group, and contact are required.' });
    }

    try {

        // ── Step 1: Check the 90-day rule ─────────────────────────
        // Only do this check if the donor gave a donation date
        if (last_donation_date) {

            // Find all existing donors with the same phone number
            const existingDonors = await dbQuery(
                'SELECT * FROM Donors WHERE contact = ?',
                [contact]
            );

            // Loop through and check if any of them donated too recently
            const today = new Date();
            for (const donor of existingDonors) {
                if (!donor.last_donation_date) continue;

                const lastDate   = new Date(donor.last_donation_date);
                const diffMs     = today - lastDate;
                const daysPassed = Math.floor(diffMs / (1000 * 60 * 60 * 24));

                if (daysPassed < 90) {
                    return res.status(400).json({
                        error: 'This donor donated recently. They must wait 90 days before donating again.'
                    });
                }
            }
        }

        // ── Step 2: Insert the new donor row ───────────────────────
        // INSERT INTO adds one new row to the table.
        // The ? marks are safe placeholders — mysql fills them in
        // from the array, preventing SQL injection.
        const insertResult = await dbQuery(
            'INSERT INTO Donors (name, blood_group, contact, last_donation_date) VALUES (?, ?, ?, ?)',
            [name, blood_group, contact, last_donation_date || null]
        );

        // insertId is the id number MySQL assigned to this new donor
        const newDonorId = insertResult.insertId;

        // If a donation date was given, add it to the history log too
        if (last_donation_date) {
            await dbQuery(
                'INSERT INTO Donation_Log (donor_id, blood_group, donated_at, notes) VALUES (?, ?, ?, ?)',
                [newDonorId, blood_group, last_donation_date, 'Registered via system']
            );
        }

        // ── Step 3: Add blood group to stock if it is brand new ────
        // First check if this blood group already exists in stock
        const stockRows = await dbQuery(
            'SELECT * FROM Blood_Stock WHERE blood_group = ?',
            [blood_group]
        );

        // If no row was found for this blood group, create one with 0 units
        // This makes the new group appear on the Stock dashboard
        if (stockRows.length === 0) {
            await dbQuery(
                'INSERT INTO Blood_Stock (blood_group, units_available) VALUES (?, ?)',
                [blood_group, 0]
            );
        }

        res.status(201).json({ message: 'Donor registered successfully!', id: newDonorId });

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to add donor.' });
    }
});


// ==========================================================
//  ROUTE 3 — DELETE /delete-donor/:id
//  Remove one donor using their id number.
//
//  SQL used:
//    SELECT * FROM Donation_Log WHERE donor_id = ?
//    → Find all donation history rows for this donor
//
//    DELETE FROM Donation_Log WHERE donor_id = ?
//    → Delete their history first
//
//    DELETE FROM Donors WHERE id = ?
//    → Then delete the donor themselves
//
//  Note: We delete the Donation_Log rows manually first
//  because those rows reference the donor's id. If we delete
//  the donor first, the history rows would be "orphaned"
//  (pointing to a donor that no longer exists).
// ==========================================================
app.delete('/delete-donor/:id', async (req, res) => {
    const donorId = req.params.id;

    try {

        // First, delete this donor's donation history
        await dbQuery(
            'DELETE FROM Donation_Log WHERE donor_id = ?',
            [donorId]
        );

        // Then delete the donor themselves
        const result = await dbQuery(
            'DELETE FROM Donors WHERE id = ?',
            [donorId]
        );

        // affectedRows = how many rows were actually deleted
        // If 0, the donor id did not exist
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: 'Donor not found.' });
        }

        res.json({ message: 'Donor deleted successfully.' });

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to delete donor.' });
    }
});


// ==========================================================
//  ROUTE 4 — GET /stock
//  Returns all blood groups and how many bags are available.
//
//  SQL used:
//    SELECT * FROM Blood_Stock ORDER BY blood_group
//    → Read every row from Blood_Stock, sorted A to Z
// ==========================================================
app.get('/stock', async (req, res) => {
    try {
        const rows = await dbQuery('SELECT * FROM Blood_Stock ORDER BY blood_group');
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch stock.' });
    }
});


// ==========================================================
//  ROUTE 5 — POST /request-blood
//  Give blood to a patient. Reduces the stock count by the
//  number of units requested, and saves a record of it.
//  Expects JSON body: { blood_group, patient_name, reason, units }
//
//  Three steps:
//    Step 1 → Check how many bags are currently available
//    Step 2 → If enough: subtract from stock, save "fulfilled"
//    Step 3 → If not enough: save "rejected", don't touch stock
//
//  SQL used:
//    SELECT * FROM Blood_Stock WHERE blood_group = ?
//    → Read the current stock for the requested blood type
//
//    UPDATE Blood_Stock SET units_available = ? WHERE blood_group = ?
//    → Save the new (reduced) stock number
//
//    INSERT INTO Blood_Requests (...) VALUES (?, ?, ?, ?, ?)
//    → Save a record of this request (fulfilled or rejected)
// ==========================================================
app.post('/request-blood', async (req, res) => {
    const { blood_group, patient_name, reason, units = 1 } = req.body;

    if (!blood_group || !patient_name) {
        return res.status(400).json({ error: 'Blood group and patient name are required.' });
    }
    if (units < 1 || units > 10) {
        return res.status(400).json({ error: 'Units must be between 1 and 10.' });
    }

    try {

        // ── Step 1: Read the current stock for this blood group ────
        const stockRows = await dbQuery(
            'SELECT * FROM Blood_Stock WHERE blood_group = ?',
            [blood_group]
        );

        // If no row found, this blood group does not exist in stock
        if (stockRows.length === 0) {
            return res.status(404).json({ error: `Blood group ${blood_group} not found in stock.` });
        }

        const currentUnits = stockRows[0].units_available;

        // ── Step 2: Not enough stock → save rejected and stop ──────
        if (currentUnits < units) {

            // Save a "rejected" record so we have the full history
            await dbQuery(
                'INSERT INTO Blood_Requests (blood_group, patient_name, reason, units, status) VALUES (?, ?, ?, ?, ?)',
                [blood_group, patient_name, reason || null, units, 'rejected']
            );

            return res.status(400).json({
                error: `Not enough stock. Requested: ${units}, available: ${currentUnits}.`
            });
        }

        // ── Step 3: Enough stock → subtract and save fulfilled ─────

        // Calculate the new stock number in JavaScript
        const newUnits = currentUnits - units;

        // UPDATE changes an existing row.
        // SET units_available = ? replaces the old number with the new one.
        // WHERE blood_group = ? makes sure we only change this blood type.
        await dbQuery(
            'UPDATE Blood_Stock SET units_available = ? WHERE blood_group = ?',
            [newUnits, blood_group]
        );

        // Save a "fulfilled" record in the request history
        await dbQuery(
            'INSERT INTO Blood_Requests (blood_group, patient_name, reason, units, status) VALUES (?, ?, ?, ?, ?)',
            [blood_group, patient_name, reason || null, units, 'fulfilled']
        );

        res.json({
            message:   `${units} unit(s) of ${blood_group} successfully given to ${patient_name}.`,
            remaining: newUnits
        });

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Blood request failed.' });
    }
});


// ==========================================================
//  ROUTE 6 — GET /analytics
//  Returns summary numbers for the dashboard.
//
//  Instead of complex SQL with GROUP BY and JOIN, we fetch
//  the raw rows and count/sum them in JavaScript — much
//  easier to follow step by step.
//
//  SQL used:
//    SELECT * FROM Donation_Log
//    SELECT * FROM Blood_Requests
//    SELECT * FROM Donors
//    SELECT * FROM Blood_Stock WHERE units_available < 5
//    → All simple SELECT queries, no joins or grouping
// ==========================================================
app.get('/analytics', async (req, res) => {
    try {

        // ── Fetch all raw data with simple SELECT queries ──────────
        const allDonations = await dbQuery('SELECT * FROM Donation_Log');
        const allRequests  = await dbQuery('SELECT * FROM Blood_Requests');
        const allDonors    = await dbQuery('SELECT * FROM Donors');

        // Blood groups with fewer than 5 bags — simple WHERE filter
        const criticalStock = await dbQuery(
            'SELECT * FROM Blood_Stock WHERE units_available < 5 ORDER BY units_available ASC'
        );

        // ── Count donations per blood group (in JavaScript) ────────
        // We build an object like: { 'A+': 3, 'O+': 5, 'B-': 1 }
        const donationCountMap = {};
        for (const row of allDonations) {
            const group = row.blood_group;
            if (!donationCountMap[group]) donationCountMap[group] = 0;
            donationCountMap[group]++;
        }
        // Convert to an array and sort by most donated first
        const donationsByGroup = Object.keys(donationCountMap)
            .map(group => ({ blood_group: group, total_donations: donationCountMap[group] }))
            .sort((a, b) => b.total_donations - a.total_donations);

        // ── Count fulfilled vs rejected requests (in JavaScript) ───
        let fulfilledCount = 0, rejectedCount = 0;
        let fulfilledUnits = 0, rejectedUnits = 0;
        for (const row of allRequests) {
            if (row.status === 'fulfilled') {
                fulfilledCount++;
                fulfilledUnits += row.units;
            } else {
                rejectedCount++;
                rejectedUnits += row.units;
            }
        }
        const requestSummary = [
            { status: 'fulfilled', total_requests: fulfilledCount, total_units: fulfilledUnits },
            { status: 'rejected',  total_requests: rejectedCount,  total_units: rejectedUnits  }
        ];

        // ── Count donations per donor (in JavaScript) ──────────────
        // Build a map: { donorId: donationCount }
        const donorDonationCount = {};
        for (const row of allDonations) {
            const id = row.donor_id;
            if (!donorDonationCount[id]) donorDonationCount[id] = 0;
            donorDonationCount[id]++;
        }
        // Attach donation count to each donor, then sort and take top 5
        const topDonors = allDonors
            .map(donor => ({
                name:           donor.name,
                blood_group:    donor.blood_group,
                donation_count: donorDonationCount[donor.id] || 0
            }))
            .sort((a, b) => b.donation_count - a.donation_count)
            .slice(0, 5);

        // Send everything back together
        res.json({ donationsByGroup, requestSummary, topDonors, criticalStock });

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to load analytics.' });
    }
});


// ==========================================================
//  ROUTE 7 — GET /request-history
//  Returns the last 50 blood request records, newest first.
//
//  SQL used:
//    SELECT * FROM Blood_Requests ORDER BY requested_at DESC LIMIT 50
//    → Read all columns, sort newest first, only return 50 rows
// ==========================================================
app.get('/request-history', async (req, res) => {
    try {
        const rows = await dbQuery(
            'SELECT * FROM Blood_Requests ORDER BY requested_at DESC LIMIT 50'
        );
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch request history.' });
    }
});


// Start the server
app.listen(PORT, () => {
    console.log(`🚀  Server running at http://localhost:${PORT}`);
});
