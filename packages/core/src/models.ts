/**
 * Core domain types and data shapes shared across the entire project (V1 + V2).
 * Defines contacts, permissions, speed dials, calling hours, call records, events,
 * and the voice-ready PhoneAction union without any database or UI dependencies.
 */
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

// ---------------------------------------------------------------------------
// V2 Domain Models (Additive — Zero Breaking Changes to V1)
// ---------------------------------------------------------------------------

export type CallEventType =
  | "missed_history_opened"
  | "missed_item_heard"
  | "voicemail_played"
  | "callback_requested"
  | "callback_connected"
  | "callback_blocked";

export interface CallEvent {
  id: string;
  callId: string | null;
  deviceId: string;
  eventType: CallEventType;
  metadata: Record<string, unknown> | null;
  occurredAt: string;
}

export interface MissedCallReview {
  callId: string;
  deviceId: string;
  heardAt: string;
}

export interface MissedCallGroup {
  groupKey: string;
  contactId: string | null;
  callerName: string;
  callCount: number;
  latestCallId: string;
  latestCalledAt: string;
  unheardCount: number;
  hasVoicemail: boolean;
  latestVoicemailText: string | null;
  callIds: string[];
}

export interface DeviceEventMetrics {
  missedHistoryOpens: number;
  itemsHeard: number;
  voicemailsPlayed: number;
  callbackAttempts: number;
  callbacksConnected: number;
  callbacksBlocked: number;
  connectRate: number | null;
}

export type PhoneAction =
  | { type: "OPEN_MISSED_CALLS" }
  | { type: "CALL_BACK_CURRENT" }
  | { type: "NEXT_CALLER" }
  | { type: "REPEAT_CURRENT" }
  | { type: "PLAY_VOICEMAIL_NOTE" }
  | { type: "HANG_UP" };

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
