import { describe, expect, it } from "vitest";
import {
  evaluateCallRouting,
  isWithinCallingHours,
  type CallingHoursRule,
  type Contact,
  type ContactPermission,
  type Device,
} from "../src/index.js";

const activeDevice: Device = {
  id: "dev_1",
  familyId: "fam_1",
  name: "Kitchen Tin Thimble",
  isActive: true,
  createdAt: "2026-12-26T00:00:00.000Z",
};

const grandma: Contact = {
  id: "cnt_grandma",
  familyId: "fam_1",
  name: "Grandma Rose",
  phoneNumber: "555-0101",
  relationship: "Grandmother",
  createdAt: "2026-12-26T00:00:00.000Z",
  updatedAt: "2026-12-26T00:00:00.000Z",
};

const approvedPerm: ContactPermission = {
  id: "perm_1",
  deviceId: "dev_1",
  contactId: "cnt_grandma",
  status: "approved",
  updatedBy: "parent",
  updatedAt: "2026-12-26T00:00:00.000Z",
};

const daytimeRule: CallingHoursRule = {
  deviceId: "dev_1",
  enabled: true,
  startMinuteOfDay: 7 * 60, // 07:00
  endMinuteOfDay: 20 * 60, // 20:00
  timezone: "UTC",
};

describe("evaluateCallRouting (V1)", () => {
  it("allows an approved contact inside calling hours", () => {
    const decision = evaluateCallRouting({
      device: activeDevice,
      direction: "outbound",
      targetPhoneNumber: "555-0101",
      contact: grandma,
      permission: approvedPerm,
      callingHours: daytimeRule,
      now: new Date("2026-12-26T15:00:00.000Z"),
    });

    expect(decision).toEqual({
      allowed: true,
      emergency: false,
      blockReason: null,
    });
  });

  it("blocks unknown callers with contact_not_approved", () => {
    const decision = evaluateCallRouting({
      device: activeDevice,
      direction: "inbound",
      targetPhoneNumber: "555-9999",
      contact: null,
      permission: null,
      callingHours: daytimeRule,
      now: new Date("2026-12-26T15:00:00.000Z"),
    });

    expect(decision).toEqual({
      allowed: false,
      emergency: false,
      blockReason: "contact_not_approved",
    });
  });

  it("blocks revoked contacts with permission_revoked", () => {
    const decision = evaluateCallRouting({
      device: activeDevice,
      direction: "outbound",
      targetPhoneNumber: "555-0101",
      contact: grandma,
      permission: { ...approvedPerm, status: "blocked" },
      callingHours: daytimeRule,
      now: new Date("2026-12-26T15:00:00.000Z"),
    });

    expect(decision).toEqual({
      allowed: false,
      emergency: false,
      blockReason: "permission_revoked",
    });
  });

  it("blocks calls outside calling hours", () => {
    const decision = evaluateCallRouting({
      device: activeDevice,
      direction: "outbound",
      targetPhoneNumber: "555-0101",
      contact: grandma,
      permission: approvedPerm,
      callingHours: daytimeRule,
      now: new Date("2026-12-26T22:30:00.000Z"),
    });

    expect(decision).toEqual({
      allowed: false,
      emergency: false,
      blockReason: "outside_calling_hours",
    });
  });

  it("allows 911 outbound calls even outside calling hours and without a contact", () => {
    const decision = evaluateCallRouting({
      device: { ...activeDevice, isActive: false },
      direction: "outbound",
      targetPhoneNumber: "911",
      contact: null,
      permission: null,
      callingHours: daytimeRule,
      now: new Date("2026-12-26T23:45:00.000Z"),
    });

    expect(decision).toEqual({
      allowed: true,
      emergency: true,
      blockReason: null,
    });
  });

  it("blocks calls on inactive devices", () => {
    const decision = evaluateCallRouting({
      device: { ...activeDevice, isActive: false },
      direction: "inbound",
      targetPhoneNumber: "555-0101",
      contact: grandma,
      permission: approvedPerm,
      callingHours: daytimeRule,
      now: new Date("2026-12-26T15:00:00.000Z"),
    });

    expect(decision).toEqual({
      allowed: false,
      emergency: false,
      blockReason: "device_inactive",
    });
  });

  it("bypasses calling hours check when disabled", () => {
    expect(
      isWithinCallingHours(
        { ...daytimeRule, enabled: false },
        new Date("2026-12-26T23:30:00.000Z"),
      ),
    ).toBe(true);
  });
});
