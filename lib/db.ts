import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

// One SQLite file under .data/. Kept on globalThis so dev hot-reloads reuse the handle.
const g = globalThis as unknown as { __matchModeDb2?: DatabaseSync };

export function db(): DatabaseSync {
  if (!g.__matchModeDb2) {
    const dir = path.join(process.cwd(), ".data");
    fs.mkdirSync(dir, { recursive: true });
    // v2: fans log in by email, runs have a host, and there is a pre-kick-off lobby.
    const d = new DatabaseSync(path.join(dir, "matchmode-v2.db"));
    d.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS fans (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        team_id TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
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
    g.__matchModeDb2 = d;
  }
  return g.__matchModeDb2;
}
