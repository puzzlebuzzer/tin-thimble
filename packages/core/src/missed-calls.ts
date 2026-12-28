/**
 * V2 child-facing missed-call read model, spoken prompt builder, and audio menu reducer.
 * Groups repeated missed calls by caller, resolves live contact names, turns PhoneAction
 * inputs (keypad or future voice) into calm spoken prompts, and computes event metrics.
 */
import {
  type BlockReason,
  type CallEvent,
  type CallRecord,
  type Contact,
  type DeviceEventMetrics,
  type MissedCallGroup,
  type MissedCallReview,
  type PhoneAction,
  normalizePhoneNumber,
} from "./models.js";

export interface BuildMissedCallGroupsInput {
  calls: CallRecord[];
  contacts: Contact[];
  reviews: MissedCallReview[];
}

/**
 * V2 Read Model: groups inbound missed CallRecords by caller, ordered by most
 * recent missed call first, resolving live contact names while preserving
 * historical CallRecords untouched.
 */
export function buildMissedCallGroups(
  input: BuildMissedCallGroupsInput,
): MissedCallGroup[] {
  const contactById = new Map(input.contacts.map((c) => [c.id, c]));
  const heardIds = new Set(input.reviews.map((r) => r.callId));

  const missedCalls = input.calls
    .filter((c) => c.direction === "inbound" && c.outcome === "missed")
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));

  const groupsByKey = new Map<string, MissedCallGroup>();

  for (const call of missedCalls) {
    const groupKey = call.contactId
      ? `contact:${call.contactId}`
      : `number:${normalizePhoneNumber(call.callerNumber) || call.callerNumber}`;

    const liveContact = call.contactId ? contactById.get(call.contactId) : null;
    const displayName = liveContact?.name ?? call.callerNameSnapshot;
    const isUnheard = !heardIds.has(call.id);

    const existing = groupsByKey.get(groupKey);
    if (!existing) {
      groupsByKey.set(groupKey, {
        groupKey,
        contactId: call.contactId,
        callerName: displayName,
        callCount: 1,
        latestCallId: call.id,
        latestCalledAt: call.startedAt,
        unheardCount: isUnheard ? 1 : 0,
        hasVoicemail: call.hasVoicemail,
        latestVoicemailText: call.voicemailText,
        callIds: [call.id],
      });
    } else {
      existing.callCount += 1;
      if (isUnheard) existing.unheardCount += 1;
      if (call.hasVoicemail) {
        existing.hasVoicemail = true;
        if (!existing.latestVoicemailText && call.voicemailText) {
          existing.latestVoicemailText = call.voicemailText;
        }
      }
      existing.callIds.push(call.id);
    }
  }

  return Array.from(groupsByKey.values()).sort((a, b) =>
    b.latestCalledAt.localeCompare(a.latestCalledAt),
  );
}

/**
 * Formats an ISO timestamp into calm spoken clock time like "3:42".
 */
export function formatSpokenTime(
  isoTimestamp: string,
  timezone = "America/Los_Angeles",
): string {
  try {
    const formatted = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(isoTimestamp));
    // Strip AM/PM for concise natural spoken prompts ("3:42")
    return formatted.replace(/\s?(AM|PM)$/i, "");
  } catch {
    const d = new Date(isoTimestamp);
    const h = d.getUTCHours() % 12 || 12;
    const m = d.getUTCMinutes().toString().padStart(2, "0");
    return `${h}:${m}`;
  }
}

export function buildCallerAnnouncement(
  group: MissedCallGroup,
  options: {
    totalGroups: number;
    includeSummaryHeader: boolean;
    includeFullInstructions: boolean;
    timezone?: string;
  },
): string {
  const timeStr = formatSpokenTime(group.latestCalledAt, options.timezone);

  const summaryPrefix =
    options.includeSummaryHeader && options.totalGroups > 1
      ? `You have ${options.totalGroups} people who called. `
      : "";

  const callPhrase =
    group.callCount === 1
      ? `${group.callerName} called at ${timeStr}`
      : `${group.callerName} called ${group.callCount} times, last at ${timeStr}`;

  const voicemailSuffix = group.hasVoicemail ? ", and left a message." : ".";

  const hasMultiple = options.totalGroups > 1;
  let instructions: string;

  if (options.includeFullInstructions) {
    const parts = ["Press 1 to call back"];
    if (hasMultiple) parts.push("2 for next");
    if (hasMultiple || group.hasVoicemail) parts.push("3 to repeat");
    if (group.hasVoicemail) parts.push("4 to hear the message");

    if (parts.length === 1) {
      instructions = "Press 1 to call back, or hang up when you're done.";
    } else {
      const last = parts.pop()!;
      instructions = `${parts.join(", ")}, or ${last}.`;
    }
  } else {
    // Abbreviated follow-up prompt so the phone never nags
    const parts = ["Press 1 to call back"];
    if (hasMultiple) parts.push("2 for next");
    if (group.hasVoicemail) parts.push("4 to hear the message");
    if (parts.length === 1) {
      instructions = "Press 1 to call back.";
    } else {
      const last = parts.pop()!;
      instructions = `${parts.join(", ")}, or ${last}.`;
    }
  }

  return `${summaryPrefix}${callPhrase}${voicemailSuffix} ${instructions}`;
}

export function buildBlockedCallbackPrompt(
  callerName: string,
  blockReason: BlockReason | null,
): string {
  switch (blockReason) {
    case "outside_calling_hours":
      return "It's quiet time right now. Try again during calling hours.";
    case "permission_revoked":
    case "contact_not_approved":
      return `You can't call ${callerName} right now. Ask a grown-up if you'd like to call them.`;
    case "device_inactive":
      return "This phone is paused right now. Ask a grown-up for help.";
    default:
      return `Unable to call ${callerName} right now.`;
  }
}

export type MissedCallMenuPhase =
  | "idle"
  | "reviewing"
  | "requesting_callback"
  | "connected";

export interface MissedCallMenuState {
  phase: MissedCallMenuPhase;
  currentIndex: number;
  prompt: string;
  hasAnnouncedInstructions: boolean;
  pendingCallbackCallId: string | null;
}

export interface MissedCallMenuTransition {
  state: MissedCallMenuState;
  markHeardCallIds: string[];
  playedVoicemailCallId: string | null;
  requestedCallbackCallId: string | null;
}

export const INITIAL_MISSED_CALL_MENU_STATE: MissedCallMenuState = {
  phase: "idle",
  currentIndex: 0,
  prompt: "",
  hasAnnouncedInstructions: false,
  pendingCallbackCallId: null,
};

/**
 * Pure state machine reducer mapping hardware buttons (or future voice intents)
 * via the typed PhoneAction boundary into deterministic audio menu transitions.
 */
export function reduceMissedCallMenu(
  state: MissedCallMenuState,
  action: PhoneAction,
  groups: MissedCallGroup[],
  timezone = "America/Los_Angeles",
): MissedCallMenuTransition {
  switch (action.type) {
    case "OPEN_MISSED_CALLS": {
      if (groups.length === 0) {
        return {
          state: {
            phase: "idle",
            currentIndex: 0,
            prompt: "No missed calls right now.",
            hasAnnouncedInstructions: false,
            pendingCallbackCallId: null,
          },
          markHeardCallIds: [],
          playedVoicemailCallId: null,
          requestedCallbackCallId: null,
        };
      }

      const first = groups[0]!;
      const prompt = buildCallerAnnouncement(first, {
        totalGroups: groups.length,
        includeSummaryHeader: true,
        includeFullInstructions: true,
        timezone,
      });

      return {
        state: {
          phase: "reviewing",
          currentIndex: 0,
          prompt,
          hasAnnouncedInstructions: true,
          pendingCallbackCallId: null,
        },
        markHeardCallIds: first.callIds,
        playedVoicemailCallId: null,
        requestedCallbackCallId: null,
      };
    }

    case "NEXT_CALLER": {
      if (state.phase !== "reviewing" || groups.length === 0) {
        return {
          state,
          markHeardCallIds: [],
          playedVoicemailCallId: null,
          requestedCallbackCallId: null,
        };
      }
      const nextIndex = (state.currentIndex + 1) % groups.length;
      const group = groups[nextIndex]!;
      const prompt = buildCallerAnnouncement(group, {
        totalGroups: groups.length,
        includeSummaryHeader: false,
        includeFullInstructions: false,
        timezone,
      });

      return {
        state: {
          ...state,
          currentIndex: nextIndex,
          prompt,
          pendingCallbackCallId: null,
        },
        markHeardCallIds: group.callIds,
        playedVoicemailCallId: null,
        requestedCallbackCallId: null,
      };
    }

    case "REPEAT_CURRENT": {
      if (state.phase !== "reviewing" || groups.length === 0) {
        return {
          state,
          markHeardCallIds: [],
          playedVoicemailCallId: null,
          requestedCallbackCallId: null,
        };
      }
      const safeIndex = Math.min(state.currentIndex, groups.length - 1);
      const group = groups[safeIndex]!;
      const prompt = buildCallerAnnouncement(group, {
        totalGroups: groups.length,
        includeSummaryHeader: false,
        includeFullInstructions: true,
        timezone,
      });
      return {
        state: {
          ...state,
          currentIndex: safeIndex,
          prompt,
          pendingCallbackCallId: null,
        },
        markHeardCallIds: [],
        playedVoicemailCallId: null,
        requestedCallbackCallId: null,
      };
    }

    case "PLAY_VOICEMAIL_NOTE": {
      if (state.phase !== "reviewing" || groups.length === 0) {
        return {
          state,
          markHeardCallIds: [],
          playedVoicemailCallId: null,
          requestedCallbackCallId: null,
        };
      }
      const safeIndex = Math.min(state.currentIndex, groups.length - 1);
      const group = groups[safeIndex]!;
      if (!group.hasVoicemail) {
        return {
          state: {
            ...state,
            prompt: `${group.callerName} did not leave a message. Press 1 to call back, or 2 for next.`,
          },
          markHeardCallIds: [],
          playedVoicemailCallId: null,
          requestedCallbackCallId: null,
        };
      }

      const message =
        group.latestVoicemailText ??
        "They left a quick hello and asked you to call back when you can.";
      return {
        state: {
          ...state,
          prompt: `Message from ${group.callerName}: "${message}" Press 1 to call back, or hang up when you're done.`,
        },
        markHeardCallIds: [],
        playedVoicemailCallId: group.latestCallId,
        requestedCallbackCallId: null,
      };
    }

    case "CALL_BACK_CURRENT": {
      if (state.phase !== "reviewing" || groups.length === 0) {
        return {
          state,
          markHeardCallIds: [],
          playedVoicemailCallId: null,
          requestedCallbackCallId: null,
        };
      }
      const safeIndex = Math.min(state.currentIndex, groups.length - 1);
      const group = groups[safeIndex]!;
      return {
        state: {
          ...state,
          phase: "requesting_callback",
          pendingCallbackCallId: group.latestCallId,
          prompt: `Checking if we can call ${group.callerName}…`,
        },
        markHeardCallIds: [],
        playedVoicemailCallId: null,
        requestedCallbackCallId: group.latestCallId,
      };
    }

    case "HANG_UP": {
      return {
        state: {
          ...INITIAL_MISSED_CALL_MENU_STATE,
          prompt: "Handset placed back on the cradle.",
        },
        markHeardCallIds: [],
        playedVoicemailCallId: null,
        requestedCallbackCallId: null,
      };
    }
  }
}

export function computeEventMetrics(events: CallEvent[]): DeviceEventMetrics {
  let missedHistoryOpens = 0;
  let itemsHeard = 0;
  let voicemailsPlayed = 0;
  let callbackAttempts = 0;
  let callbacksConnected = 0;
  let callbacksBlocked = 0;

  for (const ev of events) {
    switch (ev.eventType) {
      case "missed_history_opened":
        missedHistoryOpens += 1;
        break;
      case "missed_item_heard":
        itemsHeard += 1;
        break;
      case "voicemail_played":
        voicemailsPlayed += 1;
        break;
      case "callback_requested":
        callbackAttempts += 1;
        break;
      case "callback_connected":
        callbacksConnected += 1;
        break;
      case "callback_blocked":
        callbacksBlocked += 1;
        break;
    }
  }

  const connectRate =
    callbackAttempts > 0
      ? Math.round((callbacksConnected / callbackAttempts) * 100) / 100
      : null;

  return {
    missedHistoryOpens,
    itemsHeard,
    voicemailsPlayed,
    callbackAttempts,
    callbacksConnected,
    callbacksBlocked,
    connectRate,
  };
}
