/**
 * Single authoritative call-routing gate for every inbound, outbound, and callback call.
 * Pure functions that enforce 911 emergency bypass, device active state, approved contacts,
 * live permissions, and calling-hours windows using an injectable clock.
 */
import {
  type BlockReason,
  type CallDirection,
  type CallingHoursRule,
  type Contact,
  type ContactPermission,
  type Device,
  normalizePhoneNumber,
} from "./models.js";

export interface EvaluateCallRoutingInput {
  device: Device;
  direction: CallDirection;
  targetPhoneNumber: string;
  contact: Contact | null;
  permission: ContactPermission | null;
  callingHours: CallingHoursRule | null;
  now: Date;
}

export interface CallRoutingDecision {
  allowed: boolean;
  emergency: boolean;
  blockReason: BlockReason | null;
}

/**
 * Computes the minute of day (0..1439) for `date` in the given IANA timezone.
 * Falls back to UTC if the timezone identifier is unrecognized.
 */
export function getMinuteOfDayInTimezone(date: Date, timezone: string): number {
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
    });
    const parts = formatter.formatToParts(date);
    const hourPart = parts.find((p) => p.type === "hour")?.value ?? "0";
    const minutePart = parts.find((p) => p.type === "minute")?.value ?? "0";
    const hour = Number(hourPart) % 24;
    const minute = Number(minutePart);
    return hour * 60 + minute;
  } catch {
    return date.getUTCHours() * 60 + date.getUTCMinutes();
  }
}

/**
 * Evaluates whether `now` falls inside the configured calling-hours window.
 * Supports both normal daytime windows (e.g., 07:00-20:00) and overnight windows.
 */
export function isWithinCallingHours(rule: CallingHoursRule, now: Date): boolean {
  if (!rule.enabled) {
    return true;
  }

  const currentMinute = getMinuteOfDayInTimezone(now, rule.timezone);
  const { startMinuteOfDay, endMinuteOfDay } = rule;

  if (startMinuteOfDay === endMinuteOfDay) {
    return true;
  }

  if (startMinuteOfDay < endMinuteOfDay) {
    return currentMinute >= startMinuteOfDay && currentMinute < endMinuteOfDay;
  }

  // Overnight window, e.g. 20:00 -> 07:00
  return currentMinute >= startMinuteOfDay || currentMinute < endMinuteOfDay;
}

/**
 * Single authoritative authorization gate for every inbound and outbound call.
 * Never trusts client-supplied permission flags.
 */
export function evaluateCallRouting(
  input: EvaluateCallRoutingInput,
): CallRoutingDecision {
  const normalizedTarget = normalizePhoneNumber(input.targetPhoneNumber);

  // 1. Emergency 911 outbound calls always bypass contact and quiet-hours checks.
  if (input.direction === "outbound" && normalizedTarget === "911") {
    return {
      allowed: true,
      emergency: true,
      blockReason: null,
    };
  }

  // 2. Inactive devices cannot place or receive calls.
  if (!input.device.isActive) {
    return {
      allowed: false,
      emergency: false,
      blockReason: "device_inactive",
    };
  }

  // 3. Contact must exist in the family directory.
  if (!input.contact) {
    return {
      allowed: false,
      emergency: false,
      blockReason: "contact_not_approved",
    };
  }

  // 4. Device-specific permission must currently be approved.
  if (!input.permission || input.permission.status !== "approved") {
    return {
      allowed: false,
      emergency: false,
      blockReason: "permission_revoked",
    };
  }

  // 5. Enforce calling-hours window when enabled.
  if (input.callingHours && !isWithinCallingHours(input.callingHours, input.now)) {
    return {
      allowed: false,
      emergency: false,
      blockReason: "outside_calling_hours",
    };
  }

  return {
    allowed: true,
    emergency: false,
    blockReason: null,
  };
}
