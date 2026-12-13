// Prepares the demo database.
//   node scripts/seed.mjs           creates .data/ if needed and keeps an existing database
//   node scripts/seed.mjs --reset   deletes the database for a clean demo (stop the server first)
//
// The three replay matches are built into the code (lib/match-data.ts), so there is nothing to insert:
// the app creates every table on first use, with no fans and every match "Ready to kick off".
import fs from "node:fs";
import path from "node:path";

const dir = path.join(process.cwd(), ".data");
const reset = process.argv.includes("--reset");
fs.mkdirSync(dir, { recursive: true });

if (reset) {
  let removed = 0;
  for (const f of fs.readdirSync(dir)) {
    if (!/^matchmode-v2.*\.db(-shm|-wal)?$/.test(f)) continue;
    try {
      fs.rmSync(path.join(dir, f));
      removed += 1;
    } catch (e) {
      console.error(`Could not delete .data/${f}. Stop the dev server first, then run this again.`);
      process.exit(1);
    }
  }
  console.log(removed ? "Demo database deleted: no fans, every match ready to kick off." : "No demo database yet: nothing to reset.");
} else {
  const exists = fs.existsSync(path.join(dir, "matchmode-v2.db"));
  console.log(exists ? "Using the existing demo database (npm run seed -- --reset for a clean one)." : "Fresh demo database: it is created on first use.");
}
