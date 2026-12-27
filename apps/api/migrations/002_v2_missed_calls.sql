-- 002_v2_missed_calls.sql
-- V2 Additive Migration: Child-Accessible Missed Calls & Event Ledger
-- Zero modifications to V1 tables; fully backward compatible with V1 call_records.

CREATE TABLE IF NOT EXISTS call_events (
  id TEXT PRIMARY KEY,
  call_id TEXT REFERENCES call_records(id) ON DELETE SET NULL,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'missed_history_opened',
      'missed_item_heard',
      'voicemail_played',
      'callback_requested',
      'callback_connected',
      'callback_blocked'
    )
  ),
  metadata_json TEXT,
  occurred_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_call_events_device_occurred
  ON call_events(device_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS missed_call_reviews (
  call_id TEXT NOT NULL REFERENCES call_records(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  heard_at TEXT NOT NULL,
  PRIMARY KEY (call_id, device_id)
);

CREATE INDEX IF NOT EXISTS idx_missed_call_reviews_device
  ON missed_call_reviews(device_id);
