-- 001_v1_baseline.sql
-- V1 Baseline Schema: Parent-Managed Call History & Permissions
-- Written in standard SQL compatible with both SQLite (local/tests) and PostgreSQL.

CREATE TABLE IF NOT EXISTS families (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone_number TEXT NOT NULL,
  relationship TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_contacts_family_id ON contacts(family_id);

CREATE TABLE IF NOT EXISTS contact_permissions (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('approved', 'blocked')),
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (device_id, contact_id)
);

CREATE INDEX IF NOT EXISTS idx_permissions_device_id ON contact_permissions(device_id);

CREATE TABLE IF NOT EXISTS speed_dial_assignments (
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  slot INTEGER NOT NULL CHECK (slot IN (1, 2, 3, 4)),
  contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  PRIMARY KEY (device_id, slot),
  UNIQUE (device_id, contact_id)
);

CREATE TABLE IF NOT EXISTS calling_hours_rules (
  device_id TEXT PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 1,
  start_minute_of_day INTEGER NOT NULL,
  end_minute_of_day INTEGER NOT NULL,
  timezone TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS call_records (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  contact_id TEXT REFERENCES contacts(id) ON DELETE SET NULL,
  caller_number TEXT NOT NULL,
  caller_name_snapshot TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  outcome TEXT NOT NULL CHECK (outcome IN ('answered', 'missed', 'blocked')),
  block_reason TEXT CHECK (
    block_reason IS NULL OR block_reason IN (
      'contact_not_approved',
      'permission_revoked',
      'outside_calling_hours',
      'device_inactive'
    )
  ),
  started_at TEXT NOT NULL,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  has_voicemail INTEGER NOT NULL DEFAULT 0,
  voicemail_text TEXT
);

CREATE INDEX IF NOT EXISTS idx_call_records_device_started
  ON call_records(device_id, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_call_records_device_missed
  ON call_records(device_id, direction, outcome, started_at DESC);
