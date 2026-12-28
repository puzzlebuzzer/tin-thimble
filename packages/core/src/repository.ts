/**
 * Defines the TinThimbleRepository storage interface for reading and saving domain data
 * without coupling business logic to a specific database.
 * Also provides InMemoryRepository, the RAM-backed implementation used by the browser demo and unit tests.
 */
import {
  type CallEvent,
  type CallRecord,
  type CallingHoursRule,
  type Contact,
  type ContactPermission,
  type Device,
  type Family,
  type MissedCallReview,
  type SpeedDialAssignment,
  type SpeedDialSlot,
  normalizePhoneNumber,
} from "./models.js";
import { createSeedDataset, type SeedDataset } from "./seed.js";

export interface TinThimbleRepository {
  getFamilyById(familyId: string): Family | null;
  getDeviceById(deviceId: string): Device | null;
  listDevicesByFamily(familyId: string): Device[];
  listContactsByFamily(familyId: string): Contact[];
  getContactById(contactId: string): Contact | null;
  findContactByPhoneNumber(familyId: string, phoneNumber: string): Contact | null;
  createContact(contact: Contact): Contact;
  updateContactName(contactId: string, name: string, updatedAt: string): Contact | null;

  listPermissionsByDevice(deviceId: string): ContactPermission[];
  getPermission(deviceId: string, contactId: string): ContactPermission | null;
  upsertPermission(permission: ContactPermission): ContactPermission;

  listSpeedDialsByDevice(deviceId: string): SpeedDialAssignment[];
  getSpeedDialBySlot(deviceId: string, slot: SpeedDialSlot): SpeedDialAssignment | null;
  setSpeedDial(assignment: SpeedDialAssignment): SpeedDialAssignment;
  clearSpeedDial(deviceId: string, slot: SpeedDialSlot): void;

  getCallingHoursRule(deviceId: string): CallingHoursRule | null;
  upsertCallingHoursRule(rule: CallingHoursRule): CallingHoursRule;

  addCallRecord(record: CallRecord): CallRecord;
  getCallRecordById(callId: string): CallRecord | null;
  listCallRecordsByDevice(
    deviceId: string,
    options?: { missedOnly?: boolean },
  ): CallRecord[];

  // V2 additive repository methods
  addCallEvent(event: CallEvent): CallEvent;
  listCallEventsByDevice(deviceId: string): CallEvent[];
  markMissedCallsHeard(
    deviceId: string,
    callIds: string[],
    heardAt: string,
  ): MissedCallReview[];
  listMissedCallReviewsByDevice(deviceId: string): MissedCallReview[];
}

export class InMemoryRepository implements TinThimbleRepository {
  private families = new Map<string, Family>();
  private devices = new Map<string, Device>();
  private contacts = new Map<string, Contact>();
  private permissions = new Map<string, ContactPermission>();
  private speedDials = new Map<string, SpeedDialAssignment>();
  private callingHours = new Map<string, CallingHoursRule>();
  private callRecords: CallRecord[] = [];
  private callEvents: CallEvent[] = [];
  private missedCallReviews = new Map<string, MissedCallReview>();

  constructor(seed: SeedDataset | null = createSeedDataset()) {
    if (seed) {
      this.loadSeed(seed);
    }
  }

  loadSeed(seed: SeedDataset): void {
    this.families.set(seed.family.id, { ...seed.family });
    for (const d of seed.devices) {
      this.devices.set(d.id, { ...d });
    }
    for (const c of seed.contacts) {
      this.contacts.set(c.id, { ...c });
    }
    for (const p of seed.permissions) {
      this.permissions.set(this.permKey(p.deviceId, p.contactId), { ...p });
    }
    for (const sd of seed.speedDials) {
      this.speedDials.set(this.slotKey(sd.deviceId, sd.slot), { ...sd });
    }
    for (const rule of seed.callingHoursRules) {
      this.callingHours.set(rule.deviceId, { ...rule });
    }
    this.callRecords = seed.callRecords.map((r) => ({ ...r }));
  }

  private permKey(deviceId: string, contactId: string): string {
    return `${deviceId}::${contactId}`;
  }

  private slotKey(deviceId: string, slot: SpeedDialSlot): string {
    return `${deviceId}::${slot}`;
  }

  getFamilyById(familyId: string): Family | null {
    const f = this.families.get(familyId);
    return f ? { ...f } : null;
  }

  getDeviceById(deviceId: string): Device | null {
    const d = this.devices.get(deviceId);
    return d ? { ...d } : null;
  }

  listDevicesByFamily(familyId: string): Device[] {
    return Array.from(this.devices.values())
      .filter((d) => d.familyId === familyId)
      .map((d) => ({ ...d }));
  }

  listContactsByFamily(familyId: string): Contact[] {
    return Array.from(this.contacts.values())
      .filter((c) => c.familyId === familyId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name))
      .map((c) => ({ ...c }));
  }

  getContactById(contactId: string): Contact | null {
    const c = this.contacts.get(contactId);
    return c ? { ...c } : null;
  }

  findContactByPhoneNumber(familyId: string, phoneNumber: string): Contact | null {
    const target = normalizePhoneNumber(phoneNumber);
    for (const c of this.contacts.values()) {
      if (c.familyId === familyId && normalizePhoneNumber(c.phoneNumber) === target) {
        return { ...c };
      }
    }
    return null;
  }

  createContact(contact: Contact): Contact {
    this.contacts.set(contact.id, { ...contact });
    return { ...contact };
  }

  updateContactName(contactId: string, name: string, updatedAt: string): Contact | null {
    const existing = this.contacts.get(contactId);
    if (!existing) return null;
    const updated: Contact = { ...existing, name, updatedAt };
    this.contacts.set(contactId, updated);
    return { ...updated };
  }

  listPermissionsByDevice(deviceId: string): ContactPermission[] {
    return Array.from(this.permissions.values())
      .filter((p) => p.deviceId === deviceId)
      .map((p) => ({ ...p }));
  }

  getPermission(deviceId: string, contactId: string): ContactPermission | null {
    const p = this.permissions.get(this.permKey(deviceId, contactId));
    return p ? { ...p } : null;
  }

  upsertPermission(permission: ContactPermission): ContactPermission {
    this.permissions.set(this.permKey(permission.deviceId, permission.contactId), {
      ...permission,
    });
    return { ...permission };
  }

  listSpeedDialsByDevice(deviceId: string): SpeedDialAssignment[] {
    return Array.from(this.speedDials.values())
      .filter((sd) => sd.deviceId === deviceId)
      .sort((a, b) => a.slot - b.slot)
      .map((sd) => ({ ...sd }));
  }

  getSpeedDialBySlot(deviceId: string, slot: SpeedDialSlot): SpeedDialAssignment | null {
    const sd = this.speedDials.get(this.slotKey(deviceId, slot));
    return sd ? { ...sd } : null;
  }

  setSpeedDial(assignment: SpeedDialAssignment): SpeedDialAssignment {
    // Ensure a contact is not duplicated across two slots on the same device
    for (const [key, existing] of this.speedDials.entries()) {
      if (
        existing.deviceId === assignment.deviceId &&
        existing.contactId === assignment.contactId &&
        existing.slot !== assignment.slot
      ) {
        this.speedDials.delete(key);
      }
    }
    this.speedDials.set(this.slotKey(assignment.deviceId, assignment.slot), {
      ...assignment,
    });
    return { ...assignment };
  }

  clearSpeedDial(deviceId: string, slot: SpeedDialSlot): void {
    this.speedDials.delete(this.slotKey(deviceId, slot));
  }

  getCallingHoursRule(deviceId: string): CallingHoursRule | null {
    const rule = this.callingHours.get(deviceId);
    return rule ? { ...rule } : null;
  }

  upsertCallingHoursRule(rule: CallingHoursRule): CallingHoursRule {
    this.callingHours.set(rule.deviceId, { ...rule });
    return { ...rule };
  }

  addCallRecord(record: CallRecord): CallRecord {
    this.callRecords.push({ ...record });
    return { ...record };
  }

  getCallRecordById(callId: string): CallRecord | null {
    const found = this.callRecords.find((r) => r.id === callId);
    return found ? { ...found } : null;
  }

  listCallRecordsByDevice(
    deviceId: string,
    options?: { missedOnly?: boolean },
  ): CallRecord[] {
    return this.callRecords
      .filter((r) => {
        if (r.deviceId !== deviceId) return false;
        if (options?.missedOnly) {
          return r.direction === "inbound" && r.outcome === "missed";
        }
        return true;
      })
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .map((r) => ({ ...r }));
  }

  addCallEvent(event: CallEvent): CallEvent {
    this.callEvents.push({
      ...event,
      metadata: event.metadata ? { ...event.metadata } : null,
    });
    return { ...event };
  }

  listCallEventsByDevice(deviceId: string): CallEvent[] {
    return this.callEvents
      .filter((e) => e.deviceId === deviceId)
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
      .map((e) => ({
        ...e,
        metadata: e.metadata ? { ...e.metadata } : null,
      }));
  }

  markMissedCallsHeard(
    deviceId: string,
    callIds: string[],
    heardAt: string,
  ): MissedCallReview[] {
    const saved: MissedCallReview[] = [];
    for (const callId of callIds) {
      const key = `${deviceId}::${callId}`;
      const existing = this.missedCallReviews.get(key);
      if (existing) {
        saved.push({ ...existing });
      } else {
        const review: MissedCallReview = { callId, deviceId, heardAt };
        this.missedCallReviews.set(key, review);
        saved.push({ ...review });
      }
    }
    return saved;
  }

  listMissedCallReviewsByDevice(deviceId: string): MissedCallReview[] {
    return Array.from(this.missedCallReviews.values())
      .filter((r) => r.deviceId === deviceId)
      .map((r) => ({ ...r }));
  }
}
