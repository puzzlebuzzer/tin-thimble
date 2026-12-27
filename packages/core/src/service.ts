import {
  type BlockReason,
  type CallRecord,
  type CallingHoursRule,
  type Contact,
  type ContactPermission,
  type ContactWithPermission,
  type DeviceOverview,
  DomainError,
  type PermissionStatus,
  type SpeedDialAssignment,
  type SpeedDialSlot,
  isValidSpeedDialSlot,
  normalizePhoneNumber,
} from "./models.js";
import type { TinThimbleRepository } from "./repository.js";
import { evaluateCallRouting } from "./routing.js";

export interface AddContactInput {
  deviceId: string;
  name: string;
  phoneNumber: string;
  relationship?: string | null;
  initialStatus?: PermissionStatus;
  updatedBy?: string;
}

export interface PlaceOutboundCallInput {
  deviceId: string;
  phoneNumber?: string;
  slot?: SpeedDialSlot;
  durationSeconds?: number;
  now?: Date;
}

export interface OutboundCallResult {
  allowed: boolean;
  emergency: boolean;
  blockReason: BlockReason | null;
  callerName: string;
  callRecord: CallRecord;
}

export interface ReceiveInboundCallInput {
  deviceId: string;
  phoneNumber: string;
  callerName?: string;
  answered: boolean;
  durationSeconds?: number;
  hasVoicemail?: boolean;
  voicemailText?: string | null;
  now?: Date;
}

export interface InboundCallResult {
  allowed: boolean;
  blockReason: BlockReason | null;
  callerName: string;
  callRecord: CallRecord;
}

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter}`;
}

export class TinThimbleService {
  constructor(
    private readonly repo: TinThimbleRepository,
    private readonly nowProvider: () => Date = () => new Date(),
  ) {}

  getDeviceOverview(deviceId: string): DeviceOverview {
    const device = this.repo.getDeviceById(deviceId);
    if (!device) {
      throw new DomainError("NOT_FOUND", `Device '${deviceId}' not found`);
    }

    const family = this.repo.getFamilyById(device.familyId);
    if (!family) {
      throw new DomainError("NOT_FOUND", `Family '${device.familyId}' not found`);
    }

    const contacts = this.repo.listContactsByFamily(family.id);
    const permissions = this.repo.listPermissionsByDevice(deviceId);
    const speedDials = this.repo.listSpeedDialsByDevice(deviceId);
    const callingHours = this.repo.getCallingHoursRule(deviceId) ?? {
      deviceId,
      enabled: false,
      startMinuteOfDay: 7 * 60,
      endMinuteOfDay: 20 * 60,
      timezone: "America/Los_Angeles",
    };

    const permByContact = new Map(permissions.map((p) => [p.contactId, p]));
    const slotByContact = new Map(speedDials.map((sd) => [sd.contactId, sd.slot]));

    const contactsWithPerm: ContactWithPermission[] = contacts.map((contact) => ({
      contact,
      permission: permByContact.get(contact.id) ?? null,
      speedDialSlot: slotByContact.get(contact.id) ?? null,
    }));

    return {
      family,
      device,
      contacts: contactsWithPerm,
      speedDials,
      callingHours,
    };
  }

  addContact(input: AddContactInput): {
    contact: Contact;
    permission: ContactPermission;
  } {
    const device = this.repo.getDeviceById(input.deviceId);
    if (!device) {
      throw new DomainError("NOT_FOUND", `Device '${input.deviceId}' not found`);
    }

    const trimmedName = input.name.trim();
    const trimmedPhone = input.phoneNumber.trim();
    if (!trimmedName) {
      throw new DomainError("VALIDATION_ERROR", "Contact name is required");
    }
    if (!normalizePhoneNumber(trimmedPhone)) {
      throw new DomainError("VALIDATION_ERROR", "Valid phone number is required");
    }

    const nowIso = this.nowProvider().toISOString();
    const contact: Contact = {
      id: nextId("cnt"),
      familyId: device.familyId,
      name: trimmedName,
      phoneNumber: trimmedPhone,
      relationship: input.relationship?.trim() || null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.repo.createContact(contact);

    const permission: ContactPermission = {
      id: nextId("perm"),
      deviceId: device.id,
      contactId: contact.id,
      status: input.initialStatus ?? "approved",
      updatedBy: input.updatedBy ?? "parent",
      updatedAt: nowIso,
    };
    this.repo.upsertPermission(permission);

    return { contact, permission };
  }

  renameContact(contactId: string, name: string): Contact {
    const trimmedName = name.trim();
    if (!trimmedName) {
      throw new DomainError("VALIDATION_ERROR", "Contact name cannot be empty");
    }
    const updated = this.repo.updateContactName(
      contactId,
      trimmedName,
      this.nowProvider().toISOString(),
    );
    if (!updated) {
      throw new DomainError("NOT_FOUND", `Contact '${contactId}' not found`);
    }
    return updated;
  }

  setContactPermission(
    deviceId: string,
    contactId: string,
    status: PermissionStatus,
    updatedBy = "parent",
  ): ContactPermission {
    const device = this.repo.getDeviceById(deviceId);
    if (!device) {
      throw new DomainError("NOT_FOUND", `Device '${deviceId}' not found`);
    }
    const contact = this.repo.getContactById(contactId);
    if (!contact || contact.familyId !== device.familyId) {
      throw new DomainError("NOT_FOUND", `Contact '${contactId}' not found`);
    }

    const existing = this.repo.getPermission(deviceId, contactId);
    const permission: ContactPermission = {
      id: existing?.id ?? nextId("perm"),
      deviceId,
      contactId,
      status,
      updatedBy,
      updatedAt: this.nowProvider().toISOString(),
    };
    return this.repo.upsertPermission(permission);
  }

  setSpeedDial(
    deviceId: string,
    slot: number,
    contactId: string | null,
  ): SpeedDialAssignment | null {
    const device = this.repo.getDeviceById(deviceId);
    if (!device) {
      throw new DomainError("NOT_FOUND", `Device '${deviceId}' not found`);
    }
    if (!isValidSpeedDialSlot(slot)) {
      throw new DomainError("VALIDATION_ERROR", "Speed-dial slot must be 1, 2, 3, or 4");
    }

    if (contactId === null) {
      this.repo.clearSpeedDial(deviceId, slot);
      return null;
    }

    const contact = this.repo.getContactById(contactId);
    if (!contact || contact.familyId !== device.familyId) {
      throw new DomainError("NOT_FOUND", `Contact '${contactId}' not found`);
    }

    return this.repo.setSpeedDial({ deviceId, slot, contactId });
  }

  updateCallingHours(rule: CallingHoursRule): CallingHoursRule {
    const device = this.repo.getDeviceById(rule.deviceId);
    if (!device) {
      throw new DomainError("NOT_FOUND", `Device '${rule.deviceId}' not found`);
    }
    if (
      rule.startMinuteOfDay < 0 ||
      rule.startMinuteOfDay >= 1440 ||
      rule.endMinuteOfDay < 0 ||
      rule.endMinuteOfDay >= 1440
    ) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "Calling hours minutes must be between 0 and 1439",
      );
    }
    return this.repo.upsertCallingHoursRule(rule);
  }

  listCallRecords(
    deviceId: string,
    options?: { missedOnly?: boolean },
  ): CallRecord[] {
    const device = this.repo.getDeviceById(deviceId);
    if (!device) {
      throw new DomainError("NOT_FOUND", `Device '${deviceId}' not found`);
    }
    return this.repo.listCallRecordsByDevice(deviceId, options);
  }

  placeOutboundCall(input: PlaceOutboundCallInput): OutboundCallResult {
    const device = this.repo.getDeviceById(input.deviceId);
    if (!device) {
      throw new DomainError("NOT_FOUND", `Device '${input.deviceId}' not found`);
    }

    let contact: Contact | null = null;
    let targetNumber = input.phoneNumber?.trim() ?? "";

    if (input.slot !== undefined) {
      if (!isValidSpeedDialSlot(input.slot)) {
        throw new DomainError("VALIDATION_ERROR", "Speed-dial slot must be 1-4");
      }
      const assignment = this.repo.getSpeedDialBySlot(device.id, input.slot);
      if (!assignment) {
        throw new DomainError(
          "VALIDATION_ERROR",
          `Speed-dial slot ${input.slot} is not assigned`,
        );
      }
      contact = this.repo.getContactById(assignment.contactId);
      targetNumber = contact?.phoneNumber ?? "";
    } else {
      if (!normalizePhoneNumber(targetNumber)) {
        throw new DomainError("VALIDATION_ERROR", "Phone number or slot is required");
      }
      contact = this.repo.findContactByPhoneNumber(device.familyId, targetNumber);
    }

    const permission = contact
      ? this.repo.getPermission(device.id, contact.id)
      : null;
    const callingHours = this.repo.getCallingHoursRule(device.id);
    const now = input.now ?? this.nowProvider();

    const decision = evaluateCallRouting({
      device,
      direction: "outbound",
      targetPhoneNumber: targetNumber,
      contact,
      permission,
      callingHours,
      now,
    });

    const callerName = decision.emergency
      ? "Emergency Services (911)"
      : (contact?.name ?? targetNumber);

    const record: CallRecord = {
      id: nextId("call"),
      deviceId: device.id,
      contactId: decision.emergency ? null : (contact?.id ?? null),
      callerNumber: decision.emergency ? "911" : (contact?.phoneNumber ?? targetNumber),
      callerNameSnapshot: callerName,
      direction: "outbound",
      outcome: decision.allowed ? "answered" : "blocked",
      blockReason: decision.blockReason,
      startedAt: now.toISOString(),
      durationSeconds: decision.allowed ? (input.durationSeconds ?? 45) : 0,
      hasVoicemail: false,
      voicemailText: null,
    };

    this.repo.addCallRecord(record);

    return {
      allowed: decision.allowed,
      emergency: decision.emergency,
      blockReason: decision.blockReason,
      callerName,
      callRecord: record,
    };
  }

  receiveInboundCall(input: ReceiveInboundCallInput): InboundCallResult {
    const device = this.repo.getDeviceById(input.deviceId);
    if (!device) {
      throw new DomainError("NOT_FOUND", `Device '${input.deviceId}' not found`);
    }

    const phoneNumber = input.phoneNumber.trim();
    if (!normalizePhoneNumber(phoneNumber)) {
      throw new DomainError("VALIDATION_ERROR", "Caller phone number is required");
    }

    const contact = this.repo.findContactByPhoneNumber(device.familyId, phoneNumber);
    const permission = contact
      ? this.repo.getPermission(device.id, contact.id)
      : null;
    const callingHours = this.repo.getCallingHoursRule(device.id);
    const now = input.now ?? this.nowProvider();

    const decision = evaluateCallRouting({
      device,
      direction: "inbound",
      targetPhoneNumber: phoneNumber,
      contact,
      permission,
      callingHours,
      now,
    });

    const callerName = contact?.name ?? input.callerName?.trim() ?? "Unknown Caller";
    const outcome = !decision.allowed
      ? "blocked"
      : input.answered
        ? "answered"
        : "missed";

    const voicemailText =
      outcome === "missed" && input.hasVoicemail && input.voicemailText?.trim()
        ? input.voicemailText.trim()
        : null;

    const record: CallRecord = {
      id: nextId("call"),
      deviceId: device.id,
      contactId: contact?.id ?? null,
      callerNumber: contact?.phoneNumber ?? phoneNumber,
      callerNameSnapshot: callerName,
      direction: "inbound",
      outcome,
      blockReason: decision.blockReason,
      startedAt: now.toISOString(),
      durationSeconds: outcome === "answered" ? (input.durationSeconds ?? 60) : 0,
      hasVoicemail: outcome === "missed" && Boolean(input.hasVoicemail || voicemailText),
      voicemailText,
    };

    this.repo.addCallRecord(record);

    return {
      allowed: decision.allowed,
      blockReason: decision.blockReason,
      callerName,
      callRecord: record,
    };
  }
}
