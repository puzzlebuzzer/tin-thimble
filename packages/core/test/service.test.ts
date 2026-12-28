import { describe, expect, it } from "vitest";
import {
  DEFAULT_DEVICE_ID,
  InMemoryRepository,
  SIBLING_DEVICE_ID,
  TinThimbleService,
} from "../src/index.js";

// 2026-12-26T20:00:00Z = 12:00 PM PST (inside 07:00-20:00 America/Los_Angeles)
const DAYTIME_NOW = new Date("2026-12-26T20:00:00.000Z");
// 2026-12-27T06:30:00Z = 10:30 PM PST (outside 07:00-20:00 America/Los_Angeles)
const QUIET_HOURS_NOW = new Date("2026-12-27T06:30:00.000Z");

describe("TinThimbleService (V1)", () => {
  it("preserves speed-dial slot and historical call records when revoking permission", () => {
    const repo = new InMemoryRepository();
    const service = new TinThimbleService(repo, () => DAYTIME_NOW);

    // Place an approved outbound call via Speed Dial 1 (Grandma Rose)
    const firstCall = service.placeOutboundCall({
      deviceId: DEFAULT_DEVICE_ID,
      slot: 1,
      now: DAYTIME_NOW,
    });
    expect(firstCall.allowed).toBe(true);
    expect(firstCall.callRecord.outcome).toBe("answered");

    // Parent revokes Grandma Rose
    service.setContactPermission(DEFAULT_DEVICE_ID, "cnt_grandma", "blocked");

    // Speed dial slot 1 must remain intact
    const overview = service.getDeviceOverview(DEFAULT_DEVICE_ID);
    const slot1 = overview.speedDials.find((sd) => sd.slot === 1);
    expect(slot1?.contactId).toBe("cnt_grandma");

    // New call via Speed Dial 1 is immediately blocked
    const secondCall = service.placeOutboundCall({
      deviceId: DEFAULT_DEVICE_ID,
      slot: 1,
      now: DAYTIME_NOW,
    });
    expect(secondCall.allowed).toBe(false);
    expect(secondCall.blockReason).toBe("permission_revoked");
    expect(secondCall.callRecord.outcome).toBe("blocked");

    // Historical call record from earlier is preserved untouched
    const calls = service.listCallRecords(DEFAULT_DEVICE_ID);
    const preserved = calls.find((c) => c.id === firstCall.callRecord.id);
    expect(preserved?.outcome).toBe("answered");
    expect(preserved?.callerNameSnapshot).toBe("Grandma Rose");
  });

  it("preserves historical callerNameSnapshot when a contact is renamed", () => {
    const repo = new InMemoryRepository();
    const service = new TinThimbleService(repo, () => DAYTIME_NOW);

    const beforeRename = service.receiveInboundCall({
      deviceId: DEFAULT_DEVICE_ID,
      phoneNumber: "555-0101",
      answered: false,
      hasVoicemail: true,
      voicemailText: "Call me after soccer!",
      now: DAYTIME_NOW,
    });
    expect(beforeRename.callRecord.callerNameSnapshot).toBe("Grandma Rose");

    service.renameContact("cnt_grandma", "Nana Rose");

    const calls = service.listCallRecords(DEFAULT_DEVICE_ID, { missedOnly: true });
    const found = calls.find((c) => c.id === beforeRename.callRecord.id);
    expect(found?.callerNameSnapshot).toBe("Grandma Rose");
    expect(found?.hasVoicemail).toBe(true);
    expect(found?.voicemailText).toBe("Call me after soccer!");
  });

  it("blocks regular calls during quiet hours while still allowing 911", () => {
    const repo = new InMemoryRepository();
    const service = new TinThimbleService(repo, () => QUIET_HOURS_NOW);

    const blocked = service.placeOutboundCall({
      deviceId: DEFAULT_DEVICE_ID,
      phoneNumber: "555-0102",
      now: QUIET_HOURS_NOW,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.blockReason).toBe("outside_calling_hours");

    const emergency = service.placeOutboundCall({
      deviceId: DEFAULT_DEVICE_ID,
      phoneNumber: "911",
      now: QUIET_HOURS_NOW,
    });
    expect(emergency.allowed).toBe(true);
    expect(emergency.emergency).toBe(true);
    expect(emergency.callRecord.outcome).toBe("answered");
  });

  it("enforces independent permissions, speed dials, and calling hours across sibling devices sharing contacts", () => {
    const repo = new InMemoryRepository();
    const service = new TinThimbleService(repo, () => DAYTIME_NOW);

    // Same contact (Sam, 555-0103): approved on Kitchen, blocked on Maya's Room
    const kitchenCallSam = service.placeOutboundCall({
      deviceId: DEFAULT_DEVICE_ID,
      phoneNumber: "555-0103",
      now: DAYTIME_NOW,
    });
    expect(kitchenCallSam.allowed).toBe(true);

    const mayaCallSam = service.placeOutboundCall({
      deviceId: SIBLING_DEVICE_ID,
      phoneNumber: "555-0103",
      now: DAYTIME_NOW,
    });
    expect(mayaCallSam.allowed).toBe(false);
    expect(mayaCallSam.blockReason).toBe("permission_revoked");

    // Same contact (Uncle Ben, 555-0105): blocked on Kitchen, approved on Maya's Room
    const kitchenCallBen = service.placeOutboundCall({
      deviceId: DEFAULT_DEVICE_ID,
      phoneNumber: "555-0105",
      now: DAYTIME_NOW,
    });
    expect(kitchenCallBen.allowed).toBe(false);

    const mayaCallBen = service.placeOutboundCall({
      deviceId: SIBLING_DEVICE_ID,
      phoneNumber: "555-0105",
      now: DAYTIME_NOW,
    });
    expect(mayaCallBen.allowed).toBe(true);

    // 7:30 PM PST (2026-12-27T03:30:00Z): open on Kitchen (until 8 PM), quiet on Maya's Room (closes 7 PM)
    const bedtimeNow = new Date("2026-12-27T03:30:00.000Z");
    const kitchenAt730 = service.placeOutboundCall({
      deviceId: DEFAULT_DEVICE_ID,
      phoneNumber: "555-0101",
      now: bedtimeNow,
    });
    const mayaAt730 = service.placeOutboundCall({
      deviceId: SIBLING_DEVICE_ID,
      phoneNumber: "555-0101",
      now: bedtimeNow,
    });
    expect(kitchenAt730.allowed).toBe(true);
    expect(mayaAt730.allowed).toBe(false);
    expect(mayaAt730.blockReason).toBe("outside_calling_hours");
  });
});
