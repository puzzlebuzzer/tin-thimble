import { describe, expect, it } from "vitest";
import {
  DEFAULT_DEVICE_ID,
  INITIAL_MISSED_CALL_MENU_STATE,
  InMemoryRepository,
  TinThimbleService,
  buildMissedCallGroups,
  createSeedDataset,
  reduceMissedCallMenu,
} from "../src/index.js";

const DAYTIME_NOW = new Date("2026-12-26T23:45:00.000Z"); // 3:45 PM PST
const QUIET_NOW = new Date("2026-12-27T06:30:00.000Z"); // 10:30 PM PST

describe("V2 Missed-Call Grouping & PhoneAction Reducer", () => {
  it("groups repeated missed calls by caller, preserves individual parent records, and handles voicemail", () => {
    const repo = new InMemoryRepository();
    const service = new TinThimbleService(repo, () => DAYTIME_NOW);

    // Seed already has 1 missed call from Grandma Rose (with voicemail) and 1 from Sam.
    // Add 2 more missed calls from Grandma Rose (3 total).
    service.receiveInboundCall({
      deviceId: DEFAULT_DEVICE_ID,
      phoneNumber: "555-0101",
      answered: false,
      now: new Date("2026-12-26T23:43:00.000Z"),
    });
    service.receiveInboundCall({
      deviceId: DEFAULT_DEVICE_ID,
      phoneNumber: "555-0101",
      answered: false,
      now: new Date("2026-12-26T23:44:00.000Z"),
    });

    const summary = service.getMissedCallGroups(DEFAULT_DEVICE_ID, {
      logOpenEvent: true,
    });

    expect(summary.groups).toHaveLength(2);
    expect(summary.groups[0]?.callerName).toBe("Grandma Rose");
    expect(summary.groups[0]?.callCount).toBe(3);
    expect(summary.groups[0]?.unheardCount).toBe(3);
    expect(summary.groups[0]?.hasVoicemail).toBe(true);
    expect(summary.groups[0]?.latestVoicemailText).toContain("blueberry pancakes");

    expect(summary.groups[1]?.callerName).toBe("Sam");
    expect(summary.groups[1]?.callCount).toBe(1);
    expect(summary.groups[1]?.hasVoicemail).toBe(false);

    // Parent view still sees all 4 individual missed call records
    const parentMissed = service.listCallRecords(DEFAULT_DEVICE_ID, {
      missedOnly: true,
    });
    expect(parentMissed).toHaveLength(4);
  });

  it("drives calm, non-repetitive prompts through the PhoneAction reducer", () => {
    const repo = new InMemoryRepository();
    const service = new TinThimbleService(repo, () => DAYTIME_NOW);
    const { groups } = service.getMissedCallGroups(DEFAULT_DEVICE_ID);

    // 1. Open missed calls
    const open = reduceMissedCallMenu(
      INITIAL_MISSED_CALL_MENU_STATE,
      { type: "OPEN_MISSED_CALLS" },
      groups,
      "America/Los_Angeles",
    );
    expect(open.state.phase).toBe("reviewing");
    expect(open.state.prompt).toContain("You have 2 people who called.");
    expect(open.state.prompt).toContain("Grandma Rose called at 3:42");
    expect(open.state.prompt).toContain("and left a message.");
    expect(open.state.prompt).toContain("4 to hear the message");
    expect(open.markHeardCallIds).toEqual(groups[0]!.callIds);

    // 2. Play voicemail note (Press 4)
    const vm = reduceMissedCallMenu(
      open.state,
      { type: "PLAY_VOICEMAIL_NOTE" },
      groups,
      "America/Los_Angeles",
    );
    expect(vm.state.prompt).toContain("blueberry pancakes");
    expect(vm.playedVoicemailCallId).toBe(groups[0]!.latestCallId);

    // 3. Next caller (Press 2) — abbreviated prompt without repeating summary header
    const next = reduceMissedCallMenu(
      vm.state,
      { type: "NEXT_CALLER" },
      groups,
      "America/Los_Angeles",
    );
    expect(next.state.currentIndex).toBe(1);
    expect(next.state.prompt).not.toContain("You have 2 people");
    expect(next.state.prompt).toContain("Sam called at 2:15.");
    expect(next.state.prompt).toContain("Press 1 to call back, or 2 for next.");
    expect(next.markHeardCallIds).toEqual(groups[1]!.callIds);

    // 4. Repeat current (Press 3)
    const repeat = reduceMissedCallMenu(
      next.state,
      { type: "REPEAT_CURRENT" },
      groups,
      "America/Los_Angeles",
    );
    expect(repeat.state.prompt).toContain("Sam called at 2:15.");
    expect(repeat.state.prompt).toContain("3 to repeat");

    // 5. Request callback (Press 1)
    const cb = reduceMissedCallMenu(
      repeat.state,
      { type: "CALL_BACK_CURRENT" },
      groups,
      "America/Los_Angeles",
    );
    expect(cb.state.phase).toBe("requesting_callback");
    expect(cb.requestedCallbackCallId).toBe(groups[1]!.latestCallId);

    // 6. Hang up
    const hangUp = reduceMissedCallMenu(
      cb.state,
      { type: "HANG_UP" },
      groups,
      "America/Los_Angeles",
    );
    expect(hangUp.state.phase).toBe("idle");
  });

  it("handles empty missed calls cleanly", () => {
    const empty = buildMissedCallGroups({ calls: [], contacts: [], reviews: [] });
    expect(empty).toEqual([]);

    const transition = reduceMissedCallMenu(
      INITIAL_MISSED_CALL_MENU_STATE,
      { type: "OPEN_MISSED_CALLS" },
      empty,
    );
    expect(transition.state.phase).toBe("idle");
    expect(transition.state.prompt).toBe("No missed calls right now.");
  });

  it("enforces live permission & quiet-hours checks on callback and tracks structured events", () => {
    const repo = new InMemoryRepository();
    const service = new TinThimbleService(repo, () => DAYTIME_NOW);

    // Seed has call_seed_3 (missed call from Grandma Rose)
    // Parent revokes Grandma Rose after the missed call happened
    service.setContactPermission(DEFAULT_DEVICE_ID, "cnt_grandma", "blocked");

    // Child still sees Grandma Rose in missed history
    const summary = service.getMissedCallGroups(DEFAULT_DEVICE_ID, {
      logOpenEvent: true,
    });
    expect(summary.groups[0]?.callerName).toBe("Grandma Rose");

    // Callback is blocked live!
    const blocked = service.requestCallback({
      deviceId: DEFAULT_DEVICE_ID,
      callId: "call_seed_3",
      now: DAYTIME_NOW,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.blockReason).toBe("permission_revoked");
    expect(blocked.spokenMessage).toContain("Ask a grown-up");

    // Parent restores permission -> callback connects immediately!
    service.setContactPermission(DEFAULT_DEVICE_ID, "cnt_grandma", "approved");
    const connected = service.requestCallback({
      deviceId: DEFAULT_DEVICE_ID,
      callId: "call_seed_3",
      now: DAYTIME_NOW,
    });
    expect(connected.allowed).toBe(true);
    expect(connected.callRecord.outcome).toBe("answered");

    // Quiet hours -> callback blocked!
    const quietBlocked = service.requestCallback({
      deviceId: DEFAULT_DEVICE_ID,
      callId: "call_seed_3",
      now: QUIET_NOW,
    });
    expect(quietBlocked.allowed).toBe(false);
    expect(quietBlocked.blockReason).toBe("outside_calling_hours");
    expect(quietBlocked.spokenMessage).toContain("quiet time");

    // Check event ledger metrics
    const report = service.getDeviceEvents(DEFAULT_DEVICE_ID);
    expect(report.metrics.missedHistoryOpens).toBe(1);
    expect(report.metrics.callbackAttempts).toBe(3);
    expect(report.metrics.callbacksConnected).toBe(1);
    expect(report.metrics.callbacksBlocked).toBe(2);
    expect(report.metrics.connectRate).toBe(0.33);
  });

  it("resolves renamed contact live in V2 while preserving V1 historical snapshot", () => {
    const seed = createSeedDataset();
    const repo = new InMemoryRepository(seed);
    const service = new TinThimbleService(repo, () => DAYTIME_NOW);

    service.renameContact("cnt_grandma", "Nana Rose");

    // V2 announces the updated live name
    const { groups } = service.getMissedCallGroups(DEFAULT_DEVICE_ID);
    expect(groups[0]?.callerName).toBe("Nana Rose");

    // V1 historical record snapshot stays immutable
    const records = service.listCallRecords(DEFAULT_DEVICE_ID);
    const original = records.find((r) => r.id === "call_seed_3");
    expect(original?.callerNameSnapshot).toBe("Grandma Rose");
  });

  it("marks groups heard and clears unheardCount", () => {
    const repo = new InMemoryRepository();
    const service = new TinThimbleService(repo, () => DAYTIME_NOW);

    const before = service.getMissedCallGroups(DEFAULT_DEVICE_ID);
    expect(before.totalUnheardCount).toBe(2);

    const allCallIds = before.groups.flatMap((g) => g.callIds);
    service.markMissedCallsHeard({
      deviceId: DEFAULT_DEVICE_ID,
      callIds: allCallIds,
    });

    const after = service.getMissedCallGroups(DEFAULT_DEVICE_ID);
    expect(after.totalUnheardCount).toBe(0);
    expect(after.groups.every((g) => g.unheardCount === 0)).toBe(true);
  });
});
