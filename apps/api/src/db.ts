/**
 * SQLite database bootstrap using Node's built-in node:sqlite (DatabaseSync).
 * Enables foreign keys, runs SQL files in apps/api/migrations/ in order, and seeds demo data if empty.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { createSeedDataset, type SeedDataset } from "@tin-thimble/core";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_MIGRATIONS_DIR = path.resolve(__dirname, "..", "migrations");

export function openDatabase(
  dbPath = ":memory:",
  options: { migrationsDir?: string; seed?: boolean } = {},
): DatabaseSync {
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON;");

  runMigrations(db, options.migrationsDir ?? DEFAULT_MIGRATIONS_DIR);

  if (options.seed !== false) {
    seedDatabaseIfEmpty(db, createSeedDataset());
  }

  return db;
}

export function runMigrations(
  db: DatabaseSync,
  migrationsDir = DEFAULT_MIGRATIONS_DIR,
): string[] {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db
    .prepare("SELECT filename FROM schema_migrations")
    .all() as Array<{ filename: string }>;
  const applied = new Set(appliedRows.map((row) => row.filename));

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b));

  const newlyApplied: string[] = [];

  for (const filename of files) {
    if (applied.has(filename)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, filename), "utf8");
    db.exec("BEGIN");
    try {
      db.exec(sql);
      db.prepare(
        "INSERT INTO schema_migrations (filename, applied_at) VALUES (?, ?)",
      ).run(filename, new Date().toISOString());
      db.exec("COMMIT");
      newlyApplied.push(filename);
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

  return newlyApplied;
}

export function seedDatabaseIfEmpty(db: DatabaseSync, seed: SeedDataset): void {
  const existing = db
    .prepare("SELECT COUNT(*) AS count FROM families")
    .get() as { count: number };

  if (existing.count > 0) {
    return;
  }

  db.exec("BEGIN");
  try {
    db.prepare(
      "INSERT INTO families (id, name, created_at) VALUES (?, ?, ?)",
    ).run(seed.family.id, seed.family.name, seed.family.createdAt);

    const insertDevice = db.prepare(
      "INSERT INTO devices (id, family_id, name, is_active, created_at) VALUES (?, ?, ?, ?, ?)",
    );
    for (const d of seed.devices) {
      insertDevice.run(
        d.id,
        d.familyId,
        d.name,
        d.isActive ? 1 : 0,
        d.createdAt,
      );
    }

    const insertContact = db.prepare(`
      INSERT INTO contacts (id, family_id, name, phone_number, relationship, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const c of seed.contacts) {
      insertContact.run(
        c.id,
        c.familyId,
        c.name,
        c.phoneNumber,
        c.relationship ?? null,
        c.createdAt,
        c.updatedAt,
      );
    }

    const insertPermission = db.prepare(`
      INSERT INTO contact_permissions (id, device_id, contact_id, status, updated_by, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const p of seed.permissions) {
      insertPermission.run(
        p.id,
        p.deviceId,
        p.contactId,
        p.status,
        p.updatedBy,
        p.updatedAt,
      );
    }

    const insertSpeedDial = db.prepare(`
      INSERT INTO speed_dial_assignments (device_id, slot, contact_id)
      VALUES (?, ?, ?)
    `);
    for (const sd of seed.speedDials) {
      insertSpeedDial.run(sd.deviceId, sd.slot, sd.contactId);
    }

    const insertCallingHours = db.prepare(`
      INSERT INTO calling_hours_rules (device_id, enabled, start_minute_of_day, end_minute_of_day, timezone)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const rule of seed.callingHoursRules) {
      insertCallingHours.run(
        rule.deviceId,
        rule.enabled ? 1 : 0,
        rule.startMinuteOfDay,
        rule.endMinuteOfDay,
        rule.timezone,
      );
    }

    const insertCall = db.prepare(`
      INSERT INTO call_records (
        id, device_id, contact_id, caller_number, caller_name_snapshot,
        direction, outcome, block_reason, started_at, duration_seconds,
        has_voicemail, voicemail_text
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const r of seed.callRecords) {
      insertCall.run(
        r.id,
        r.deviceId,
        r.contactId,
        r.callerNumber,
        r.callerNameSnapshot,
        r.direction,
        r.outcome,
        r.blockReason,
        r.startedAt,
        r.durationSeconds,
        r.hasVoicemail ? 1 : 0,
        r.voicemailText,
      );
    }

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
