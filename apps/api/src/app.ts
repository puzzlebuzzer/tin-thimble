/**
 * Fastify HTTP application wiring V1 and V2 REST endpoints for both the Parent App (/api/.../parent/*)
 * and the Child Handset (/api/.../device/*), guarded by role middleware and backed by TinThimbleService.
 */
import cors from "@fastify/cors";
import Fastify, { type FastifyInstance } from "fastify";
import {
  DEFAULT_DEVICE_ID,
  DomainError,
  type PermissionStatus,
  type SpeedDialSlot,
  TinThimbleService,
} from "@tin-thimble/core";
import { requireRole } from "./auth.js";
import { openDatabase } from "./db.js";
import { SqliteRepository } from "./sqlite-repository.js";

export interface BuildAppOptions {
  dbPath?: string;
  seed?: boolean;
  nowProvider?: () => Date;
}

function parseOptionalNow(raw?: string): Date | undefined {
  if (!raw) return undefined;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new DomainError("VALIDATION_ERROR", `Invalid ISO date '${raw}'`);
  }
  return parsed;
}

export async function buildApp(
  options: BuildAppOptions = {},
): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  await app.register(cors, { origin: true });

  const db = openDatabase(options.dbPath ?? ":memory:", {
    seed: options.seed ?? true,
  });
  const repo = new SqliteRepository(db);
  const service = new TinThimbleService(repo, options.nowProvider);

  app.addHook("onClose", async () => {
    db.close();
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof DomainError) {
      const status = error.code === "NOT_FOUND" ? 404 : 400;
      reply.code(status).send({ error: error.code, message: error.message });
      return;
    }
    reply.code(500).send({
      error: "INTERNAL_ERROR",
      message: error instanceof Error ? error.message : "Unexpected server error",
    });
  });

  app.get("/api/v1/health", async () => ({
    status: "ok",
    version: "2.0.0",
  }));

  // ---------------------------------------------------------------------------
  // Parent API (V1) — requires x-role: parent
  // ---------------------------------------------------------------------------
  app.register(async function parentV1Routes(parent) {
    parent.addHook("preHandler", requireRole("parent"));

    parent.get<{ Params: { id: string } }>(
      "/api/v1/parent/devices/:id/overview",
      async (request) => {
        return service.getDeviceOverview(request.params.id);
      },
    );

    parent.post<{
      Body: {
        deviceId?: string;
        name: string;
        phoneNumber: string;
        relationship?: string | null;
        initialStatus?: PermissionStatus;
      };
    }>("/api/v1/parent/contacts", async (request, reply) => {
      const body = request.body;
      const result = service.addContact({
        deviceId: body.deviceId ?? DEFAULT_DEVICE_ID,
        name: body.name,
        phoneNumber: body.phoneNumber,
        relationship: body.relationship,
        initialStatus: body.initialStatus,
      });
      return reply.code(201).send(result);
    });

    parent.patch<{
      Params: { id: string };
      Body: { name: string };
    }>("/api/v1/parent/contacts/:id", async (request) => {
      const contact = service.renameContact(request.params.id, request.body.name);
      return { contact };
    });

    parent.put<{
      Params: { id: string; contactId: string };
      Body: { status: PermissionStatus; updatedBy?: string };
    }>("/api/v1/parent/devices/:id/permissions/:contactId", async (request) => {
      const { status, updatedBy } = request.body;
      if (status !== "approved" && status !== "blocked") {
        throw new DomainError(
          "VALIDATION_ERROR",
          "status must be 'approved' or 'blocked'",
        );
      }
      const permission = service.setContactPermission(
        request.params.id,
        request.params.contactId,
        status,
        updatedBy ?? "parent",
      );
      return { permission };
    });

    parent.put<{
      Params: { id: string; slot: string };
      Body: { contactId: string | null };
    }>("/api/v1/parent/devices/:id/speed-dials/:slot", async (request) => {
      const slot = Number(request.params.slot);
      const assignment = service.setSpeedDial(
        request.params.id,
        slot,
        request.body.contactId ?? null,
      );
      return { assignment };
    });

    parent.put<{
      Params: { id: string };
      Body: {
        enabled: boolean;
        startMinuteOfDay: number;
        endMinuteOfDay: number;
        timezone: string;
      };
    }>("/api/v1/parent/devices/:id/calling-hours", async (request) => {
      const callingHours = service.updateCallingHours({
        deviceId: request.params.id,
        enabled: Boolean(request.body.enabled),
        startMinuteOfDay: Number(request.body.startMinuteOfDay),
        endMinuteOfDay: Number(request.body.endMinuteOfDay),
        timezone: request.body.timezone || "America/Los_Angeles",
      });
      return { callingHours };
    });

    parent.get<{
      Params: { id: string };
      Querystring: { missedOnly?: string };
    }>("/api/v1/parent/devices/:id/calls", async (request) => {
      const missedOnly = request.query.missedOnly === "true";
      const calls = service.listCallRecords(request.params.id, { missedOnly });
      return { calls };
    });

    // V2 Parent Event Stream & Metrics
    parent.get<{ Params: { id: string } }>(
      "/api/v2/parent/devices/:id/events",
      async (request) => {
        return service.getDeviceEvents(request.params.id);
      },
    );
  });

  // ---------------------------------------------------------------------------
  // Device API (V1) — requires x-role: device
  // ---------------------------------------------------------------------------
  app.register(async function deviceV1Routes(device) {
    device.addHook("preHandler", requireRole("device"));

    device.post<{
      Body: {
        deviceId?: string;
        phoneNumber?: string;
        slot?: SpeedDialSlot;
        durationSeconds?: number;
        now?: string;
      };
    }>("/api/v1/device/calls/outbound", async (request) => {
      return service.placeOutboundCall({
        deviceId: request.body.deviceId ?? DEFAULT_DEVICE_ID,
        phoneNumber: request.body.phoneNumber,
        slot: request.body.slot,
        durationSeconds: request.body.durationSeconds,
        now: parseOptionalNow(request.body.now),
      });
    });

    device.post<{
      Body: {
        deviceId?: string;
        phoneNumber: string;
        callerName?: string;
        answered: boolean;
        durationSeconds?: number;
        hasVoicemail?: boolean;
        voicemailText?: string | null;
        now?: string;
      };
    }>("/api/v1/device/calls/inbound", async (request) => {
      return service.receiveInboundCall({
        deviceId: request.body.deviceId ?? DEFAULT_DEVICE_ID,
        phoneNumber: request.body.phoneNumber,
        callerName: request.body.callerName,
        answered: Boolean(request.body.answered),
        durationSeconds: request.body.durationSeconds,
        hasVoicemail: request.body.hasVoicemail,
        voicemailText: request.body.voicemailText,
        now: parseOptionalNow(request.body.now),
      });
    });

    // -------------------------------------------------------------------------
    // V2 Device Endpoints — Child-Accessible Missed Calls & Live Callback Gate
    // -------------------------------------------------------------------------
    device.get<{
      Querystring: { deviceId?: string; logOpen?: string; now?: string };
    }>("/api/v2/device/missed-calls", async (request) => {
      return service.getMissedCallGroups(
        request.query.deviceId ?? DEFAULT_DEVICE_ID,
        {
          logOpenEvent: request.query.logOpen === "true",
          now: parseOptionalNow(request.query.now),
        },
      );
    });

    device.post<{
      Body: { deviceId?: string; callIds: string[]; now?: string };
    }>("/api/v2/device/missed-calls/mark-heard", async (request) => {
      if (!Array.isArray(request.body?.callIds)) {
        throw new DomainError("VALIDATION_ERROR", "callIds array is required");
      }
      const reviews = service.markMissedCallsHeard({
        deviceId: request.body.deviceId ?? DEFAULT_DEVICE_ID,
        callIds: request.body.callIds,
        now: parseOptionalNow(request.body.now),
      });
      return { reviews };
    });

    device.post<{
      Body: {
        deviceId?: string;
        callId: string;
        durationSeconds?: number;
        now?: string;
      };
    }>("/api/v2/device/callbacks", async (request) => {
      if (!request.body?.callId) {
        throw new DomainError("VALIDATION_ERROR", "callId is required");
      }
      return service.requestCallback({
        deviceId: request.body.deviceId ?? DEFAULT_DEVICE_ID,
        callId: request.body.callId,
        durationSeconds: request.body.durationSeconds,
        now: parseOptionalNow(request.body.now),
      });
    });
  });

  return app;
}
