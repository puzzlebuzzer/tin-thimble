export type PermissionStatus = "approved" | "blocked";

export type CallDirection = "inbound" | "outbound";

export type CallOutcome = "answered" | "missed" | "blocked";

export type BlockReason =
  | "contact_not_approved"
  | "permission_revoked"
  | "outside_calling_hours"
  | "device_inactive";

export type SpeedDialSlot = 1 | 2 | 3 | 4;

export interface Family {
  id: string;
  name: string;
  createdAt: string;
}

export interface Device {
  id: string;
  familyId: string;
  name: string;
  isActive: boolean;
  createdAt: string;
}

export interface Contact {
  id: string;
  familyId: string;
  name: string;
  phoneNumber: string;
  relationship?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContactPermission {
  id: string;
  deviceId: string;
  contactId: string;
  status: PermissionStatus;
  updatedBy: string;
  updatedAt: string;
}

export interface SpeedDialAssignment {
  deviceId: string;
  slot: SpeedDialSlot;
  contactId: string;
}

export interface CallingHoursRule {
  deviceId: string;
  enabled: boolean;
  startMinuteOfDay: number;
  endMinuteOfDay: number;
  timezone: string;
}

export interface CallRecord {
  id: string;
  deviceId: string;
  contactId: string | null;
  callerNumber: string;
  callerNameSnapshot: string;
  direction: CallDirection;
  outcome: CallOutcome;
  blockReason: BlockReason | null;
  startedAt: string;
  durationSeconds: number;
  hasVoicemail: boolean;
  voicemailText: string | null;
}

export interface ContactWithPermission {
  contact: Contact;
  permission: ContactPermission | null;
  speedDialSlot: SpeedDialSlot | null;
}

export interface DeviceOverview {
  family: Family;
  device: Device;
  contacts: ContactWithPermission[];
  speedDials: SpeedDialAssignment[];
  callingHours: CallingHoursRule;
}

export class DomainError extends Error {
  readonly code: "NOT_FOUND" | "VALIDATION_ERROR";

  constructor(code: "NOT_FOUND" | "VALIDATION_ERROR", message: string) {
    super(message);
    this.name = "DomainError";
    this.code = code;
  }
}

export function normalizePhoneNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return digits;
}

export function isValidSpeedDialSlot(slot: number): slot is SpeedDialSlot {
  return slot === 1 || slot === 2 || slot === 3 || slot === 4;
}
