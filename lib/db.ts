import Database from "libsql";
import fs from "node:fs";
import path from "node:path";
import { NICK_MAX, cleanNickname, nicknameHandle } from "./nickname";

/*
  The demo database, through libSQL (SQLite-compatible), with the same synchronous API everywhere.
  - Locally: one file, .data/matchmode-v2.db.
  - Hosted (Vercel): set TURSO_DATABASE_URL (libsql://…) and TURSO_AUTH_TOKEN, and every server instance
    talks to the same Turso database, so the lobby, the clock and the ranking are shared.
  The handle is kept on globalThis so dev hot-reloads (and warm serverless instances) reuse it.
*/

/** The part of the driver the app uses: run SQL, prepare a statement, get / all / run it. */
export type DatabaseSync = {
  exec(sql: string): unknown;
  prepare(sql: string): {
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
    run(...params: unknown[]): { changes: number };
  };
};

// v8 key: a dev server that was running before the latest change opens the database again.
const g = globalThis as unknown as { __matchModeDb8?: DatabaseSync };

/** Turso in production when configured; the local file otherwise. */
export const isRemoteDb = () => !!process.env.TURSO_DATABASE_URL;

function open(): DatabaseSync {
  const url = process.env.TURSO_DATABASE_URL;
  // authToken is read by the driver (index.js) but missing from its published types.
  if (url) return new Database(url, { authToken: process.env.TURSO_AUTH_TOKEN } as ConstructorParameters<typeof Database>[1]) as unknown as DatabaseSync;
  const dir = path.join(process.cwd(), ".data");
  fs.mkdirSync(dir, { recursive: true });
  // The file keeps its v2 name so existing fans, sessions and claims carry over.
  const d = new Database(path.join(dir, "matchmode-v2.db")) as unknown as DatabaseSync;
  d.exec("PRAGMA journal_mode = WAL");
  return d;
}

const FANS_V3 = `
  id TEXT PRIMARY KEY,
  handle TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  email TEXT,
  team_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
`;

export function db(): DatabaseSync {
  if (!g.__matchModeDb8) {
    // v2: runs have a host, and there is a pre-kick-off lobby. v3: fans log in by nickname; email is optional.
    const d = open();
    d.exec(`
      CREATE TABLE IF NOT EXISTS fans (${FANS_V3});
      CREATE TABLE IF NOT EXISTS runs (
        match_id TEXT PRIMARY KEY,
        started_at INTEGER NOT NULL,
        speed REAL NOT NULL,
        host_fan_id TEXT
      );
      CREATE TABLE IF NOT EXISTS lobby (
        fan_id TEXT NOT NULL,
        match_id TEXT NOT NULL,
        venue TEXT NOT NULL,
        joined_at INTEGER NOT NULL,
        PRIMARY KEY (fan_id, match_id)
      );
      CREATE TABLE IF NOT EXISTS sessions (
        fan_id TEXT NOT NULL,
        match_id TEXT NOT NULL,
        venue TEXT NOT NULL,
        intervals TEXT NOT NULL DEFAULT '[]',
        pickups TEXT NOT NULL DEFAULT '[]',
        favourite_event_id TEXT,
        joined_at INTEGER NOT NULL,
        PRIMARY KEY (fan_id, match_id)
      );
      CREATE TABLE IF NOT EXISTS claims (
        fan_id TEXT NOT NULL,
        reward_id TEXT NOT NULL,
        code TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (fan_id, reward_id)
      );
      CREATE TABLE IF NOT EXISTS wrapped (
        fan_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
    `);
    migrateFansToNicknames(d);
    migrateScoringV2(d);
    g.__matchModeDb8 = d;
  }
  return g.__matchModeDb8;
}

/**
 * v4: the attention-first scoring. Each session remembers the rules it is scored under: rows that existed
 * before this change default to 1 (the earlier rules), so every fan's season points stay exactly as they
 * were; new sessions are written with 2. Also: the full-time quiz and half-time poll answers, the reward
 * choice at Gold and Platinum, and stadium check-ins.
 */
function migrateScoringV2(d: DatabaseSync) {
  const cols = (t: string) => (d.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name);
  const s = cols("sessions");
  if (!s.includes("scoring")) d.exec("ALTER TABLE sessions ADD COLUMN scoring INTEGER NOT NULL DEFAULT 1");
  if (!s.includes("quiz")) d.exec("ALTER TABLE sessions ADD COLUMN quiz TEXT");
  if (!s.includes("poll")) d.exec("ALTER TABLE sessions ADD COLUMN poll TEXT");
  if (!cols("claims").includes("choice")) d.exec("ALTER TABLE claims ADD COLUMN choice TEXT");
  // The demo clock can wait at half-time for the host to start the second half.
  if (!cols("runs").includes("hold_at")) d.exec("ALTER TABLE runs ADD COLUMN hold_at REAL");
  // Demo shortcut (presenter mode): extra season points for one fan, to show Gold and Platinum live.
  // `checkin_match`: the match the shortcut marked as verified, so going back to real points can undo it.
  // Anti-cheat heartbeat: the last time the fan's match page was heard from (ms). Focus never runs past it.
  if (!s.includes("last_seen")) d.exec("ALTER TABLE sessions ADD COLUMN last_seen INTEGER");
  // Accessibility settings, saved per fan (JSON).
  if (!cols("fans").includes("prefs")) d.exec("ALTER TABLE fans ADD COLUMN prefs TEXT");
  d.exec(`CREATE TABLE IF NOT EXISTS demo_boost (
    fan_id TEXT PRIMARY KEY,
    points INTEGER NOT NULL,
    verified INTEGER NOT NULL DEFAULT 0,
    checkin_match TEXT
  )`);
  d.exec(`CREATE TABLE IF NOT EXISTS checkins (
    fan_id TEXT NOT NULL,
    match_id TEXT NOT NULL,
    at INTEGER NOT NULL,
    PRIMARY KEY (fan_id, match_id)
  )`);
}

/**
 * v2 → v3: fans were keyed by a required, unique email. Now the nickname (the fan's existing name) is the
 * unique login and email is optional. Every fan keeps the same id, so sessions, scores, claims and Wrapped
 * stay linked. If two fans shared a name, the later one gets " 2" (then " 3" …) so each can still log in.
 */
function migrateFansToNicknames(d: DatabaseSync) {
  const cols = d.prepare("PRAGMA table_info(fans)").all() as { name: string }[];
  if (cols.some((c) => c.name === "handle")) return;

  type Old = { id: string; email: string | null; name: string; team_id: string; created_at: number };
  const rows = d.prepare("SELECT id, email, name, team_id, created_at FROM fans ORDER BY created_at, id").all() as Old[];
  // A consistent copy of the whole database first, next to it in .data/, in case anything needs undoing.
  if (rows.length > 0 && !isRemoteDb()) {
    const backup = path.join(process.cwd(), ".data", `matchmode-v2-before-nicknames-${Date.now()}.db`);
    d.exec(`VACUUM INTO '${backup.replace(/'/g, "''")}'`);
  }
  const taken = new Set<string>();
  d.exec("BEGIN");
  try {
    d.exec(`CREATE TABLE fans_v3 (${FANS_V3})`);
    const insert = d.prepare("INSERT INTO fans_v3 (id, handle, name, email, team_id, created_at) VALUES (?, ?, ?, ?, ?, ?)");
    for (const r of rows) {
      const base = cleanNickname(r.name) || "Fan";
      let name = [...base].slice(0, NICK_MAX).join("");
      for (let i = 2; taken.has(nicknameHandle(name)); i++) {
        const suffix = ` ${i}`;
        name = [...base].slice(0, NICK_MAX - suffix.length).join("") + suffix;
      }
      taken.add(nicknameHandle(name));
      insert.run(r.id, nicknameHandle(name), name, r.email || null, r.team_id, r.created_at);
    }
    d.exec("DROP TABLE fans");
    d.exec("ALTER TABLE fans_v3 RENAME TO fans");
    d.exec("COMMIT");
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
}
