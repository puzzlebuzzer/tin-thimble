/**
 * SQLite implementation of TinThimbleRepository using prepared statements.
 * Translates between snake_case relational SQL tables and camelCase TypeScript domain models.
 */
import type { DatabaseSync } from "node:sqlite";
import {
  type BlockReason,
  type CallDirection,
  type CallEvent,
  type CallEventType,
  type CallOutcome,
  type CallRecord,
  type CallingHoursRule,
  type Contact,
  type ContactPermission,
  type Device,
  type Family,
  type MissedCallReview,
  type PermissionStatus,
  type SpeedDialAssignment,
  type SpeedDialSlot,
  type TinThimbleRepository,
  normalizePhoneNumber,
} from "@tin-thimble/core";

interface FamilyRow {
  id: string;
  name: string;
  created_at: string;
}

interface DeviceRow {
  id: string;
  family_id: string;
  name: string;
  is_active: number;
  created_at: string;
}

interface ContactRow {
  id: string;
  family_id: string;
  name: string;
  phone_number: string;
  relationship: string | null;
  created_at: string;
  updated_at: string;
}

interface PermissionRow {
  id: string;
  device_id: string;
  contact_id: string;
  status: PermissionStatus;
  updated_by: string;
  updated_at: string;
}

interface SpeedDialRow {
  device_id: string;
  slot: SpeedDialSlot;
  contact_id: string;
}

interface CallingHoursRow {
  device_id: string;
  enabled: number;
  start_minute_of_day: number;
  end_minute_of_day: number;
  timezone: string;
}

interface CallRecordRow {
  id: string;
  device_id: string;
  contact_id: string | null;
  caller_number: string;
  caller_name_snapshot: string;
  direction: CallDirection;
  outcome: CallOutcome;
  block_reason: BlockReason | null;
  started_at: string;
  duration_seconds: number;
  has_voicemail: number;
  voicemail_text: string | null;
}

interface CallEventRow {
  id: string;
  call_id: string | null;
  device_id: string;
  event_type: CallEventType;
  metadata_json: string | null;
  occurred_at: string;
}

interface MissedCallReviewRow {
  call_id: string;
  device_id: string;
  heard_at: string;
}

function mapContact(row: ContactRow): Contact {
  return {
    id: row.id,
    familyId: row.family_id,
    name: row.name,
    phoneNumber: row.phone_number,
    relationship: row.relationship,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPermission(row: PermissionRow): ContactPermission {
  return {
    id: row.id,
    deviceId: row.device_id,
    contactId: row.contact_id,
    status: row.status,
    updatedBy: row.updated_by,
    updatedAt: row.updated_at,
  };
}

function mapCallRecord(row: CallRecordRow): CallRecord {
  return {
    id: row.id,
    deviceId: row.device_id,
    contactId: row.contact_id,
    callerNumber: row.caller_number,
    callerNameSnapshot: row.caller_name_snapshot,
    direction: row.direction,
    outcome: row.outcome,
    blockReason: row.block_reason,
    startedAt: row.started_at,
    durationSeconds: row.duration_seconds,
    hasVoicemail: row.has_voicemail === 1,
    voicemailText: row.voicemail_text,
  };
}

export class SqliteRepository implements TinThimbleRepository {
  constructor(private readonly db: DatabaseSync) {}

  getFamilyById(familyId: string): Family | null {
    const row = this.db
      .prepare("SELECT id, name, created_at FROM families WHERE id = ?")
      .get(familyId) as FamilyRow | undefined;
    if (!row) return null;
    return { id: row.id, name: row.name, createdAt: row.created_at };
  }

  getDeviceById(deviceId: string): Device | null {
    const row = this.db
      .prepare(
        "SELECT id, family_id, name, is_active, created_at FROM devices WHERE id = ?",
      )
      .get(deviceId) as DeviceRow | undefined;
    if (!row) return null;
    return {
      id: row.id,
      familyId: row.family_id,
      name: row.name,
      isActive: row.is_active === 1,
      createdAt: row.created_at,
    };
  }

  listDevicesByFamily(familyId: string): Device[] {
    const rows = this.db
      .prepare(
        "SELECT id, family_id, name, is_active, created_at FROM devices WHERE family_id = ? ORDER BY created_at ASC",
      )
      .all(familyId) as unknown as DeviceRow[];
    return rows.map((row) => ({
      id: row.id,
      familyId: row.family_id,
      name: row.name,
      isActive: row.is_active === 1,
      createdAt: row.created_at,
    }));
  }

  listContactsByFamily(familyId: string): Contact[] {
    const rows = this.db
      .prepare(
        `SELECT id, family_id, name, phone_number, relationship, created_at, updated_at
         FROM contacts
         WHERE family_id = ?
         ORDER BY created_at ASC, name ASC`,
      )
      .all(familyId) as unknown as ContactRow[];
    return rows.map(mapContact);
  }

  getContactById(contactId: string): Contact | null {
    const row = this.db
      .prepare(
        `SELECT id, family_id, name, phone_number, relationship, created_at, updated_at
         FROM contacts WHERE id = ?`,
      )
      .get(contactId) as ContactRow | undefined;
    return row ? mapContact(row) : null;
  }

  findContactByPhoneNumber(familyId: string, phoneNumber: string): Contact | null {
    const target = normalizePhoneNumber(phoneNumber);
    const contacts = this.listContactsByFamily(familyId);
    return (
      contacts.find((c) => normalizePhoneNumber(c.phoneNumber) === target) ?? null
    );
  }

  createContact(contact: Contact): Contact {
    this.db
      .prepare(
        `INSERT INTO contacts (id, family_id, name, phone_number, relationship, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        contact.id,
        contact.familyId,
        contact.name,
        contact.phoneNumber,
        contact.relationship ?? null,
        contact.createdAt,
        contact.updatedAt,
      );
    return contact;
  }

  updateContactName(
    contactId: string,
    name: string,
    updatedAt: string,
  ): Contact | null {
    const result = this.db
      .prepare("UPDATE contacts SET name = ?, updated_at = ? WHERE id = ?")
      .run(name, updatedAt, contactId);
    if (result.changes === 0) return null;
    return this.getContactById(contactId);
  }

  listPermissionsByDevice(deviceId: string): ContactPermission[] {
    const rows = this.db
      .prepare(
        `SELECT id, device_id, contact_id, status, updated_by, updated_at
         FROM contact_permissions WHERE device_id = ?`,
      )
      .all(deviceId) as unknown as PermissionRow[];
    return rows.map(mapPermission);
  }

  getPermission(deviceId: string, contactId: string): ContactPermission | null {
    const row = this.db
      .prepare(
        `SELECT id, device_id, contact_id, status, updated_by, updated_at
         FROM contact_permissions
         WHERE device_id = ? AND contact_id = ?`,
      )
      .get(deviceId, contactId) as PermissionRow | undefined;
    return row ? mapPermission(row) : null;
  }

  upsertPermission(permission: ContactPermission): ContactPermission {
    this.db
      .prepare(
        `INSERT INTO contact_permissions (id, device_id, contact_id, status, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (device_id, contact_id)
         DO UPDATE SET status = excluded.status, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      )
      .run(
        permission.id,
        permission.deviceId,
        permission.contactId,
        permission.status,
        permission.updatedBy,
        permission.updatedAt,
      );
    return this.getPermission(permission.deviceId, permission.contactId) ?? permission;
  }

  listSpeedDialsByDevice(deviceId: string): SpeedDialAssignment[] {
    const rows = this.db
      .prepare(
        `SELECT device_id, slot, contact_id
         FROM speed_dial_assignments
         WHERE device_id = ?
         ORDER BY slot ASC`,
      )
      .all(deviceId) as unknown as SpeedDialRow[];
    return rows.map((row) => ({
      deviceId: row.device_id,
      slot: row.slot,
      contactId: row.contact_id,
    }));
  }

  getSpeedDialBySlot(
    deviceId: string,
    slot: SpeedDialSlot,
  ): SpeedDialAssignment | null {
    const row = this.db
      .prepare(
        `SELECT device_id, slot, contact_id
         FROM speed_dial_assignments
         WHERE device_id = ? AND slot = ?`,
      )
      .get(deviceId, slot) as SpeedDialRow | undefined;
    if (!row) return null;
    return {
      deviceId: row.device_id,
      slot: row.slot,
      contactId: row.contact_id,
    };
  }

  setSpeedDial(assignment: SpeedDialAssignment): SpeedDialAssignment {
    this.db.exec("BEGIN");
    try {
      this.db
        .prepare(
          "DELETE FROM speed_dial_assignments WHERE device_id = ? AND contact_id = ?",
        )
        .run(assignment.deviceId, assignment.contactId);
      this.db
        .prepare(
          `INSERT INTO speed_dial_assignments (device_id, slot, contact_id)
           VALUES (?, ?, ?)
           ON CONFLICT (device_id, slot)
           DO UPDATE SET contact_id = excluded.contact_id`,
        )
        .run(assignment.deviceId, assignment.slot, assignment.contactId);
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
    return assignment;
  }

  clearSpeedDial(deviceId: string, slot: SpeedDialSlot): void {
    this.db
      .prepare(
        "DELETE FROM speed_dial_assignments WHERE device_id = ? AND slot = ?",
      )
      .run(deviceId, slot);
  }

  getCallingHoursRule(deviceId: string): CallingHoursRule | null {
    const row = this.db
      .prepare(
        `SELECT device_id, enabled, start_minute_of_day, end_minute_of_day, timezone
         FROM calling_hours_rules WHERE device_id = ?`,
      )
      .get(deviceId) as CallingHoursRow | undefined;
    if (!row) return null;
    return {
      deviceId: row.device_id,
      enabled: row.enabled === 1,
      startMinuteOfDay: row.start_minute_of_day,
      endMinuteOfDay: row.end_minute_of_day,
      timezone: row.timezone,
    };
  }

  upsertCallingHoursRule(rule: CallingHoursRule): CallingHoursRule {
    this.db
      .prepare(
        `INSERT INTO calling_hours_rules (device_id, enabled, start_minute_of_day, end_minute_of_day, timezone)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (device_id)
         DO UPDATE SET
           enabled = excluded.enabled,
           start_minute_of_day = excluded.start_minute_of_day,
           end_minute_of_day = excluded.end_minute_of_day,
           timezone = excluded.timezone`,
      )
      .run(
        rule.deviceId,
        rule.enabled ? 1 : 0,
        rule.startMinuteOfDay,
        rule.endMinuteOfDay,
        rule.timezone,
      );
    return rule;
  }

  addCallRecord(record: CallRecord): CallRecord {
    this.db
      .prepare(
        `INSERT INTO call_records (
           id, device_id, contact_id, caller_number, caller_name_snapshot,
           direction, outcome, block_reason, started_at, duration_seconds,
           has_voicemail, voicemail_text
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        record.id,
        record.deviceId,
        record.contactId,
        record.callerNumber,
        record.callerNameSnapshot,
        record.direction,
        record.outcome,
        record.blockReason,
        record.startedAt,
        record.durationSeconds,
        record.hasVoicemail ? 1 : 0,
        record.voicemailText,
      );
    return record;
  }

  getCallRecordById(callId: string): CallRecord | null {
    const row = this.db
      .prepare(
        `SELECT id, device_id, contact_id, caller_number, caller_name_snapshot,
                direction, outcome, block_reason, started_at, duration_seconds,
                has_voicemail, voicemail_text
         FROM call_records WHERE id = ?`,
      )
      .get(callId) as CallRecordRow | undefined;
    return row ? mapCallRecord(row) : null;
  }

  listCallRecordsByDevice(
    deviceId: string,
    options?: { missedOnly?: boolean },
  ): CallRecord[] {
    const sql = options?.missedOnly
      ? `SELECT id, device_id, contact_id, caller_number, caller_name_snapshot,
                direction, outcome, block_reason, started_at, duration_seconds,
                has_voicemail, voicemail_text
         FROM call_records
         WHERE device_id = ? AND direction = 'inbound' AND outcome = 'missed'
         ORDER BY started_at DESC`
      : `SELECT id, device_id, contact_id, caller_number, caller_name_snapshot,
                direction, outcome, block_reason, started_at, duration_seconds,
                has_voicemail, voicemail_text
         FROM call_records
         WHERE device_id = ?
         ORDER BY started_at DESC`;

    const rows = this.db.prepare(sql).all(deviceId) as unknown as CallRecordRow[];
    return rows.map(mapCallRecord);
  }

  // -------------------------------------------------------------------------
  // V2 Additive SQLite Persistence
  // -------------------------------------------------------------------------

  addCallEvent(event: CallEvent): CallEvent {
    this.db
      .prepare(
        `INSERT INTO call_events (id, call_id, device_id, event_type, metadata_json, occurred_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        event.id,
        event.callId,
        event.deviceId,
        event.eventType,
        event.metadata ? JSON.stringify(event.metadata) : null,
        event.occurredAt,
      );
    return event;
  }

  listCallEventsByDevice(deviceId: string): CallEvent[] {
    const rows = this.db
      .prepare(
        `SELECT id, call_id, device_id, event_type, metadata_json, occurred_at
         FROM call_events
         WHERE device_id = ?
         ORDER BY occurred_at DESC`,
      )
      .all(deviceId) as unknown as CallEventRow[];

    return rows.map((row) => ({
      id: row.id,
      callId: row.call_id,
      deviceId: row.device_id,
      eventType: row.event_type,
      metadata: row.metadata_json
        ? (JSON.parse(row.metadata_json) as Record<string, unknown>)
        : null,
      occurredAt: row.occurred_at,
    }));
  }

  markMissedCallsHeard(
    deviceId: string,
    callIds: string[],
    heardAt: string,
  ): MissedCallReview[] {
    const insertStmt = this.db.prepare(
      `INSERT INTO missed_call_reviews (call_id, device_id, heard_at)
       VALUES (?, ?, ?)
       ON CONFLICT (call_id, device_id) DO NOTHING`,
    );

    this.db.exec("BEGIN");
    try {
      for (const callId of callIds) {
        insertStmt.run(callId, deviceId, heardAt);
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }

    return this.listMissedCallReviewsByDevice(deviceId).filter((r) =>
      callIds.includes(r.callId),
    );
  }

  listMissedCallReviewsByDevice(deviceId: string): MissedCallReview[] {
    const rows = this.db
      .prepare(
        `SELECT call_id, device_id, heard_at
         FROM missed_call_reviews
         WHERE device_id = ?`,
      )
      .all(deviceId) as unknown as MissedCallReviewRow[];

    return rows.map((row) => ({
      callId: row.call_id,
      deviceId: row.device_id,
      heardAt: row.heard_at,
    }));
  }
}
