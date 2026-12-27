import { afterEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { DEFAULT_DEVICE_ID } from "@tin-thimble/core";
import { buildApp } from "../src/app.js";

const DAYTIME_ISO = "2026-12-26T23:45:00.000Z"; // 3:45 PM PST
const QUIET_ISO = "2026-12-27T06:30:00.000Z"; // 10:30 PM PST

describe("Tin Thimble API (V2 Evolution & Backward Compatibility)", () => {
  let app: FastifyInstance | null = null;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = null;
    }
  });

  it("reads V1 seeded missed call records seamlessly in V2 without exposing raw phone numbers", async () => {
    app = await buildApp({ nowProvider: () => new Date(DAYTIME_ISO) });

    // V1 parent call log still works identically
    const v1Calls = await app.inject({
      method: "GET",
      url: `/api/v1/parent/devices/${DEFAULT_DEVICE_ID}/calls?missedOnly=true`,
      headers: { "x-role": "parent" },
    });
    expect(v1Calls.statusCode).toBe(200);
    expect(v1Calls.json().calls).toHaveLength(2);

    // V2 device missed-calls endpoint groups V1 seeded missed records
    const v2Missed = await app.inject({
      method: "GET",
      url: `/api/v2/device/missed-calls?deviceId=${DEFAULT_DEVICE_ID}&logOpen=true`,
      headers: { "x-role": "device" },
    });
    expect(v2Missed.statusCode).toBe(200);
    const body = v2Missed.json();
    expect(body.totalUnheardCount).toBe(2);
    expect(body.groups).toHaveLength(2);
    expect(body.groups[0].callerName).toBe("Grandma Rose");
    expect(body.groups[0].hasVoicemail).toBe(true);
    expect(body.groups[0]).not.toHaveProperty("callerNumber");
  });

  it("groups 3 repeated missed calls from Grandma + 1 from Sam into 2 groups while Parent keeps 4 records", async () => {
    app = await buildApp({ nowProvider: () => new Date(DAYTIME_ISO) });

    // Add 2 more missed inbound calls from Grandma Rose (seed already has 1 Grandma + 1 Sam)
    for (const ts of ["2026-12-26T23:43:00.000Z", "2026-12-26T23:44:00.000Z"]) {
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/device/calls/inbound",
        headers: { "x-role": "device" },
        payload: {
          deviceId: DEFAULT_DEVICE_ID,
          phoneNumber: "555-0101",
          answered: false,
          now: ts,
        },
      });
      expect(res.statusCode).toBe(200);
    }

    const v2Missed = await app.inject({
      method: "GET",
      url: `/api/v2/device/missed-calls?deviceId=${DEFAULT_DEVICE_ID}`,
      headers: { "x-role": "device" },
    });
    expect(v2Missed.json().groups).toHaveLength(2);
    expect(v2Missed.json().groups[0].callCount).toBe(3);
    expect(v2Missed.json().groups[1].callCount).toBe(1);

    const parentCalls = await app.inject({
      method: "GET",
      url: `/api/v1/parent/devices/${DEFAULT_DEVICE_ID}/calls?missedOnly=true`,
      headers: { "x-role": "parent" },
    });
    expect(parentCalls.json().calls).toHaveLength(4);
  });

  it("rejects stale-client callbacks server-side after permission revocation or quiet hours, then allows on restore", async () => {
    app = await buildApp({ nowProvider: () => new Date(DAYTIME_ISO) });

    // Child fetches missed calls while Grandma is approved (holds stale callId)
    const initial = await app.inject({
      method: "GET",
      url: `/api/v2/device/missed-calls?deviceId=${DEFAULT_DEVICE_ID}&logOpen=true`,
      headers: { "x-role": "device" },
    });
    const staleCallId = initial.json().groups[0].latestCallId as string;

    // Parent revokes Grandma Rose
    await app.inject({
      method: "PUT",
      url: `/api/v1/parent/devices/${DEFAULT_DEVICE_ID}/permissions/cnt_grandma`,
      headers: { "x-role": "parent" },
      payload: { status: "blocked" },
    });

    // Stale client sends callback request for the old callId -> blocked!
    const blockedRes = await app.inject({
      method: "POST",
      url: "/api/v2/device/callbacks",
      headers: { "x-role": "device" },
      payload: {
        deviceId: DEFAULT_DEVICE_ID,
        callId: staleCallId,
        now: DAYTIME_ISO,
      },
    });
    expect(blockedRes.statusCode).toBe(200);
    expect(blockedRes.json().allowed).toBe(false);
    expect(blockedRes.json().blockReason).toBe("permission_revoked");
    expect(blockedRes.json().spokenMessage).toContain("Ask a grown-up");

    // Parent restores permission -> callback during quiet hours still blocked!
    await app.inject({
      method: "PUT",
      url: `/api/v1/parent/devices/${DEFAULT_DEVICE_ID}/permissions/cnt_grandma`,
      headers: { "x-role": "parent" },
      payload: { status: "approved" },
    });

    const quietRes = await app.inject({
      method: "POST",
      url: "/api/v2/device/callbacks",
      headers: { "x-role": "device" },
      payload: {
        deviceId: DEFAULT_DEVICE_ID,
        callId: staleCallId,
        now: QUIET_ISO,
      },
    });
    expect(quietRes.json().allowed).toBe(false);
    expect(quietRes.json().blockReason).toBe("outside_calling_hours");

    // Callback during daytime now succeeds!
    const okRes = await app.inject({
      method: "POST",
      url: "/api/v2/device/callbacks",
      headers: { "x-role": "device" },
      payload: {
        deviceId: DEFAULT_DEVICE_ID,
        callId: staleCallId,
        now: DAYTIME_ISO,
      },
    });
    expect(okRes.json().allowed).toBe(true);
    expect(okRes.json().callRecord.outcome).toBe("answered");

    // Parent events endpoint records full structured ledger & metrics
    const eventsRes = await app.inject({
      method: "GET",
      url: `/api/v2/parent/devices/${DEFAULT_DEVICE_ID}/events`,
      headers: { "x-role": "parent" },
    });
    expect(eventsRes.statusCode).toBe(200);
    expect(eventsRes.json().metrics.missedHistoryOpens).toBe(1);
    expect(eventsRes.json().metrics.callbackAttempts).toBe(3);
    expect(eventsRes.json().metrics.callbacksConnected).toBe(1);
    expect(eventsRes.json().metrics.callbacksBlocked).toBe(2);
  });

  it("reflects renamed contacts in V2 missed calls, tracks mark-heard state, and enforces V2 auth guards", async () => {
    app = await buildApp({ nowProvider: () => new Date(DAYTIME_ISO) });

    // Rename Grandma Rose -> Grandma Bea
    await app.inject({
      method: "PATCH",
      url: "/api/v1/parent/contacts/cnt_grandma",
      headers: { "x-role": "parent" },
      payload: { name: "Grandma Bea" },
    });

    const v2Missed = await app.inject({
      method: "GET",
      url: `/api/v2/device/missed-calls?deviceId=${DEFAULT_DEVICE_ID}`,
      headers: { "x-role": "device" },
    });
    expect(v2Missed.json().groups[0].callerName).toBe("Grandma Bea");

    // Mark Grandma's missed calls as heard
    const markHeard = await app.inject({
      method: "POST",
      url: "/api/v2/device/missed-calls/mark-heard",
      headers: { "x-role": "device" },
      payload: {
        deviceId: DEFAULT_DEVICE_ID,
        callIds: v2Missed.json().groups[0].callIds,
      },
    });
    expect(markHeard.statusCode).toBe(200);

    const afterHeard = await app.inject({
      method: "GET",
      url: `/api/v2/device/missed-calls?deviceId=${DEFAULT_DEVICE_ID}`,
      headers: { "x-role": "device" },
    });
    expect(afterHeard.json().groups[0].unheardCount).toBe(0);
    expect(afterHeard.json().totalUnheardCount).toBe(1); // Only Sam remains unheard

    // Role boundaries on V2 endpoints
    const deviceTryingParentEvents = await app.inject({
      method: "GET",
      url: `/api/v2/parent/devices/${DEFAULT_DEVICE_ID}/events`,
      headers: { "x-role": "device" },
    });
    expect(deviceTryingParentEvents.statusCode).toBe(403);

    const parentTryingDeviceCallbacks = await app.inject({
      method: "POST",
      url: "/api/v2/device/callbacks",
      headers: { "x-role": "parent" },
      payload: { deviceId: DEFAULT_DEVICE_ID, callId: "call_seed_3" },
    });
    expect(parentTryingDeviceCallbacks.statusCode).toBe(403);
  });
});
