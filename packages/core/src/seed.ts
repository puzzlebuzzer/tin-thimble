import type {
  CallRecord,
  CallingHoursRule,
  Contact,
  ContactPermission,
  Device,
  Family,
  SpeedDialAssignment,
} from "./models.js";

export interface SeedDataset {
  family: Family;
  device: Device;
  contacts: Contact[];
  permissions: ContactPermission[];
  speedDials: SpeedDialAssignment[];
  callingHours: CallingHoursRule;
  callRecords: CallRecord[];
}

export const DEFAULT_FAMILY_ID = "fam_rivera";
export const DEFAULT_DEVICE_ID = "dev_kitchen_1";

export const ROWAN_INTRO_SCRIPT =
  "Hi! I'm Rowan. I built Tin Thimble because I love calm, screen-free technology that gives kids real independence while keeping parents confidently in control. Try toggling permissions or testing quiet hours to see how the shared TypeScript routing core protects every call.";

export function createSeedDataset(): SeedDataset {
  const createdAt = "2026-12-26T16:00:00.000Z";

  const family: Family = {
    id: DEFAULT_FAMILY_ID,
    name: "The Rivera Family",
    createdAt,
  };

  const device: Device = {
    id: DEFAULT_DEVICE_ID,
    familyId: DEFAULT_FAMILY_ID,
    name: "Kitchen Tin Thimble",
    isActive: true,
    createdAt,
  };

  const contacts: Contact[] = [
    {
      id: "cnt_grandma",
      familyId: DEFAULT_FAMILY_ID,
      name: "Grandma Rose",
      phoneNumber: "555-0101",
      relationship: "Grandmother",
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: "cnt_mom",
      familyId: DEFAULT_FAMILY_ID,
      name: "Mom",
      phoneNumber: "555-0102",
      relationship: "Parent",
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: "cnt_sam",
      familyId: DEFAULT_FAMILY_ID,
      name: "Sam",
      phoneNumber: "555-0103",
      relationship: "Best Friend",
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: "cnt_rowan",
      familyId: DEFAULT_FAMILY_ID,
      name: "Meet Rowan",
      phoneNumber: "555-0104",
      relationship: "Builder Intro",
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: "cnt_uncle_ben",
      familyId: DEFAULT_FAMILY_ID,
      name: "Uncle Ben",
      phoneNumber: "555-0105",
      relationship: "Uncle",
      createdAt,
      updatedAt: createdAt,
    },
  ];

  const permissions: ContactPermission[] = [
    {
      id: "perm_grandma",
      deviceId: DEFAULT_DEVICE_ID,
      contactId: "cnt_grandma",
      status: "approved",
      updatedBy: "parent_demo",
      updatedAt: createdAt,
    },
    {
      id: "perm_mom",
      deviceId: DEFAULT_DEVICE_ID,
      contactId: "cnt_mom",
      status: "approved",
      updatedBy: "parent_demo",
      updatedAt: createdAt,
    },
    {
      id: "perm_sam",
      deviceId: DEFAULT_DEVICE_ID,
      contactId: "cnt_sam",
      status: "approved",
      updatedBy: "parent_demo",
      updatedAt: createdAt,
    },
    {
      id: "perm_rowan",
      deviceId: DEFAULT_DEVICE_ID,
      contactId: "cnt_rowan",
      status: "approved",
      updatedBy: "parent_demo",
      updatedAt: createdAt,
    },
    {
      id: "perm_uncle_ben",
      deviceId: DEFAULT_DEVICE_ID,
      contactId: "cnt_uncle_ben",
      status: "blocked",
      updatedBy: "parent_demo",
      updatedAt: createdAt,
    },
  ];

  const speedDials: SpeedDialAssignment[] = [
    { deviceId: DEFAULT_DEVICE_ID, slot: 1, contactId: "cnt_grandma" },
    { deviceId: DEFAULT_DEVICE_ID, slot: 2, contactId: "cnt_mom" },
    { deviceId: DEFAULT_DEVICE_ID, slot: 3, contactId: "cnt_sam" },
    { deviceId: DEFAULT_DEVICE_ID, slot: 4, contactId: "cnt_rowan" },
  ];

  const callingHours: CallingHoursRule = {
    deviceId: DEFAULT_DEVICE_ID,
    enabled: true,
    startMinuteOfDay: 7 * 60, // 07:00
    endMinuteOfDay: 20 * 60, // 20:00
    timezone: "America/Los_Angeles",
  };

  // Timestamps chosen in Pacific Time (UTC-8 in December):
  // 2026-12-26T18:30:00Z = 10:30 AM PST
  // 2026-12-26T22:15:00Z = 2:15 PM PST
  // 2026-12-26T23:42:00Z = 3:42 PM PST
  const callRecords: CallRecord[] = [
    {
      id: "call_seed_1",
      deviceId: DEFAULT_DEVICE_ID,
      contactId: "cnt_mom",
      callerNumber: "555-0102",
      callerNameSnapshot: "Mom",
      direction: "outbound",
      outcome: "answered",
      blockReason: null,
      startedAt: "2026-12-26T18:30:00.000Z",
      durationSeconds: 192,
      hasVoicemail: false,
      voicemailText: null,
    },
    {
      id: "call_seed_2",
      deviceId: DEFAULT_DEVICE_ID,
      contactId: "cnt_sam",
      callerNumber: "555-0103",
      callerNameSnapshot: "Sam",
      direction: "inbound",
      outcome: "missed",
      blockReason: null,
      startedAt: "2026-12-26T22:15:00.000Z",
      durationSeconds: 0,
      hasVoicemail: false,
      voicemailText: null,
    },
    {
      id: "call_seed_3",
      deviceId: DEFAULT_DEVICE_ID,
      contactId: "cnt_grandma",
      callerNumber: "555-0101",
      callerNameSnapshot: "Grandma Rose",
      direction: "inbound",
      outcome: "missed",
      blockReason: null,
      startedAt: "2026-12-26T23:42:00.000Z",
      durationSeconds: 0,
      hasVoicemail: true,
      voicemailText:
        "Hi sweetie! Just calling to see if you want blueberry pancakes on Saturday.",
    },
    {
      id: "call_seed_4",
      deviceId: DEFAULT_DEVICE_ID,
      contactId: null,
      callerNumber: "555-0199",
      callerNameSnapshot: "Unknown Caller",
      direction: "inbound",
      outcome: "blocked",
      blockReason: "contact_not_approved",
      startedAt: "2026-12-26T21:05:00.000Z",
      durationSeconds: 0,
      hasVoicemail: false,
      voicemailText: null,
    },
  ];

  return {
    family,
    device,
    contacts,
    permissions,
    speedDials,
    callingHours,
    callRecords,
  };
}
