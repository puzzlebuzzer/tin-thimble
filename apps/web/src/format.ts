/**
 * Small display-formatting helpers for the web UI: clock times, call durations,
 * HTML time-input conversions, and human-friendly labels for routing block reasons.
 */
export function formatTimeFromIso(iso: string, timezone = "America/Los_Angeles"): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
}

export function minutesToTimeInput(minutes: number): string {
  const h = Math.floor(minutes / 60)
    .toString()
    .padStart(2, "0");
  const m = (minutes % 60).toString().padStart(2, "0");
  return `${h}:${m}`;
}

export function timeInputToMinutes(value: string): number {
  const [hStr, mStr] = value.split(":");
  const h = Number(hStr ?? 0);
  const m = Number(mStr ?? 0);
  return Math.max(0, Math.min(1439, h * 60 + m));
}

export function formatMinutesLabel(minutes: number): string {
  const h24 = Math.floor(minutes / 60);
  const m = minutes % 60;
  const period = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${m.toString().padStart(2, "0")} ${period}`;
}

export function formatDuration(seconds: number): string {
  if (seconds <= 0) return "—";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export function humanizeBlockReason(reason: string | null): string {
  switch (reason) {
    case "contact_not_approved":
      return "Not in approved contacts";
    case "permission_revoked":
      return "Permission paused";
    case "outside_calling_hours":
      return "Quiet hours active";
    case "device_inactive":
      return "Phone inactive";
    default:
      return "";
  }
}
