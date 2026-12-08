// Rebuilds the TEST database from scratch: drops everything, then runs every
// migration and seed in database/ in order. Runs automatically before
// `npm test`. Never touches DATABASE_URL (see tests/helpers/env.js).
const fs = require('fs');
const path = require('path');
const { dbName } = require('./helpers/env');
const { Client } = require('pg');
const bcrypt = require('bcrypt');

async function main() {
  const root = path.resolve(__dirname, '../../database');
  const files = [
    ...fs.readdirSync(path.join(root, 'migrations')).filter((f) => f.endsWith('.sql')).sort()
      .map((f) => path.join(root, 'migrations', f)),
    ...fs.readdirSync(path.join(root, 'seeds')).filter((f) => f.endsWith('.sql')).sort()
      .map((f) => path.join(root, 'seeds', f)),
  ];

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    console.log(`Resetting test database "${dbName}"...`);
    await client.query('DROP SCHEMA IF EXISTS public CASCADE');
    await client.query('CREATE SCHEMA public');
    for (const file of files) {
      try {
        // Strip a UTF-8 byte-order mark: some editors add one, Postgres rejects it.
        await client.query(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      } catch (err) {
        throw new Error(`${path.relative(root, file)}: ${err.message}`);
      }
    }
    // A real installation always has an owner account (scripts/createAdmin.js).
    await client.query(
      `INSERT INTO users (first_name, last_name, email, password_hash, role, active)
       VALUES ('Test', 'Owner', 'owner@test.example', $1, 'admin', true)`,
      [await bcrypt.hash('Owner-test-password', 4)]
    );
    const { rows } = await client.query(
      "SELECT count(*)::int AS n FROM screenings WHERE start_time > NOW() + INTERVAL '1 day'"
    );
    console.log(`Ran ${files.length} SQL files; ${rows[0].n} upcoming screenings.`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Test database reset failed:', err.message);
  process.exit(1);
});
