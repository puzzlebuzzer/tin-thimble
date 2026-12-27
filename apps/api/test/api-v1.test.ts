import { afterEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { DEFAULT_DEVICE_ID } from "@tin-thimble/core";
import { buildApp } from "../src/app.js";

const DAYTIME_ISO = "2026-12-26T20:00:00.000Z"; // 12:00 PM PST
const QUIET_ISO = "2026-12-27T06:30:00.000Z"; // 10:30 PM PST

describe("Tin Thimble API (V1)", () => {
  let app: FastifyInstance | null = null;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = null;
    }
  });

  it("enforces role boundaries: device cannot access parent endpoints (403) and missing role returns 401", async () => {
    app = await buildApp({ nowProvider: () => new Date(DAYTIME_ISO) });

    const missingAuth = await app.inject({
      method: "GET",
      url: `/api/v1/parent/devices/${DEFAULT_DEVICE_ID}/calls`,
    });
    expect(missingAuth.statusCode).toBe(401);

    const forbiddenParentRead = await app.inject({
      method: "GET",
      url: `/api/v1/parent/devices/${DEFAULT_DEVICE_ID}/calls`,
      headers: { "x-role": "device" },
    });
    expect(forbiddenParentRead.statusCode).toBe(403);

    const forbiddenDeviceCall = await app.inject({
      method: "POST",
      url: "/api/v1/device/calls/outbound",
      headers: { "x-role": "parent" },
      payload: { deviceId: DEFAULT_DEVICE_ID, slot: 1 },
    });
    expect(forbiddenDeviceCall.statusCode).toBe(403);
  });

  it("allows approved calls, blocks unapproved/revoked calls, and preserves speed-dial + history on revoke", async () => {
    app = await buildApp({ nowProvider: () => new Date(DAYTIME_ISO) });

    // Approved call via Speed Dial 1 (Grandma Rose)
    const okCall = await app.inject({
      method: "POST",
      url: "/api/v1/device/calls/outbound",
      headers: { "x-role": "device" },
      payload: { deviceId: DEFAULT_DEVICE_ID, slot: 1, now: DAYTIME_ISO },
    });
    expect(okCall.statusCode).toBe(200);
    expect(okCall.json().allowed).toBe(true);
    const firstCallId = okCall.json().callRecord.id;

    // Parent revokes Grandma Rose
    const revokeRes = await app.inject({
      method: "PUT",
      url: `/api/v1/parent/devices/${DEFAULT_DEVICE_ID}/permissions/cnt_grandma`,
      headers: { "x-role": "parent" },
      payload: { status: "blocked" },
    });
    expect(revokeRes.statusCode).toBe(200);
    expect(revokeRes.json().permission.status).toBe("blocked");

    // Speed dial slot 1 is still assigned to cnt_grandma
    const overviewRes = await app.inject({
      method: "GET",
      url: `/api/v1/parent/devices/${DEFAULT_DEVICE_ID}/overview`,
      headers: { "x-role": "parent" },
    });
    expect(overviewRes.statusCode).toBe(200);
    const speedDials = overviewRes.json().speedDials as Array<{
      slot: number;
      contactId: string;
    }>;
    expect(speedDials.find((s) => s.slot === 1)?.contactId).toBe("cnt_grandma");

    // Subsequent outbound call via Speed Dial 1 is blocked
    const blockedCall = await app.inject({
      method: "POST",
      url: "/api/v1/device/calls/outbound",
      headers: { "x-role": "device" },
      payload: { deviceId: DEFAULT_DEVICE_ID, slot: 1, now: DAYTIME_ISO },
    });
    expect(blockedCall.statusCode).toBe(200);
    expect(blockedCall.json().allowed).toBe(false);
    expect(blockedCall.json().blockReason).toBe("permission_revoked");

    // Parent call log retains the earlier answered call record intact
    const callsRes = await app.inject({
      method: "GET",
      url: `/api/v1/parent/devices/${DEFAULT_DEVICE_ID}/calls`,
      headers: { "x-role": "parent" },
    });
    expect(callsRes.statusCode).toBe(200);
    const calls = callsRes.json().calls as Array<{ id: string; outcome: string }>;
    expect(calls.find((c) => c.id === firstCallId)?.outcome).toBe("answered");
  });

  it("blocks outside calling hours except 911 and logs missed inbound calls with voicemail", async () => {
    app = await buildApp({ nowProvider: () => new Date(DAYTIME_ISO) });

    // Regular outbound call during quiet hours -> blocked
    const quietBlocked = await app.inject({
      method: "POST",
      url: "/api/v1/device/calls/outbound",
      headers: { "x-role": "device" },
      payload: {
        deviceId: DEFAULT_DEVICE_ID,
        phoneNumber: "555-0102",
        now: QUIET_ISO,
      },
    });
    expect(quietBlocked.json().allowed).toBe(false);
    expect(quietBlocked.json().blockReason).toBe("outside_calling_hours");

    // 911 during quiet hours -> allowed emergency
    const emergencyCall = await app.inject({
      method: "POST",
      url: "/api/v1/device/calls/outbound",
      headers: { "x-role": "device" },
      payload: {
        deviceId: DEFAULT_DEVICE_ID,
        phoneNumber: "911",
        now: QUIET_ISO,
      },
    });
    expect(emergencyCall.json().allowed).toBe(true);
    expect(emergencyCall.json().emergency).toBe(true);

    // Missed inbound call from approved contact with voicemail
    const missedRes = await app.inject({
      method: "POST",
      url: "/api/v1/device/calls/inbound",
      headers: { "x-role": "device" },
      payload: {
        deviceId: DEFAULT_DEVICE_ID,
        phoneNumber: "555-0103",
        answered: false,
        hasVoicemail: true,
        voicemailText: "Want to ride bikes later?",
        now: DAYTIME_ISO,
      },
    });
    expect(missedRes.statusCode).toBe(200);
    expect(missedRes.json().callRecord.outcome).toBe("missed");

    // Parent missed-only call log includes it
    const missedLog = await app.inject({
      method: "GET",
      url: `/api/v1/parent/devices/${DEFAULT_DEVICE_ID}/calls?missedOnly=true`,
      headers: { "x-role": "parent" },
    });
    const missedCalls = missedLog.json().calls as Array<{
      id: string;
      hasVoicemail: boolean;
      voicemailText: string | null;
    }>;
    const inserted = missedCalls.find(
      (c) => c.id === missedRes.json().callRecord.id,
    );
    expect(inserted?.hasVoicemail).toBe(true);
    expect(inserted?.voicemailText).toBe("Want to ride bikes later?");
  });

  it("supports adding & renaming contacts without mutating historical snapshots", async () => {
    app = await buildApp({ nowProvider: () => new Date(DAYTIME_ISO) });

    const createRes = await app.inject({
      method: "POST",
      url: "/api/v1/parent/contacts",
      headers: { "x-role": "parent" },
      payload: {
        deviceId: DEFAULT_DEVICE_ID,
        name: "Aunt Maya",
        phoneNumber: "555-0144",
        relationship: "Aunt",
        initialStatus: "approved",
      },
    });
    expect(createRes.statusCode).toBe(201);
    const contactId = createRes.json().contact.id as string;

    const inbound = await app.inject({
      method: "POST",
      url: "/api/v1/device/calls/inbound",
      headers: { "x-role": "device" },
      payload: {
        deviceId: DEFAULT_DEVICE_ID,
        phoneNumber: "555-0144",
        answered: true,
        now: DAYTIME_ISO,
      },
    });
    const callId = inbound.json().callRecord.id as string;

    const renameRes = await app.inject({
      method: "PATCH",
      url: `/api/v1/parent/contacts/${contactId}`,
      headers: { "x-role": "parent" },
      payload: { name: "Auntie Maya" },
    });
    expect(renameRes.statusCode).toBe(200);
    expect(renameRes.json().contact.name).toBe("Auntie Maya");

    const callsRes = await app.inject({
      method: "GET",
      url: `/api/v1/parent/devices/${DEFAULT_DEVICE_ID}/calls`,
      headers: { "x-role": "parent" },
    });
    const calls = callsRes.json().calls as Array<{
      id: string;
      callerNameSnapshot: string;
    }>;
    expect(calls.find((c) => c.id === callId)?.callerNameSnapshot).toBe(
      "Aunt Maya",
    );
  });
});
