/**
 * Main coordinator for the side-by-side web simulation (Child Handset + Parent Smartphone App).
 * Owns the in-browser TinThimbleService instance, V1/V2 mode, simulated clock, guided scenarios,
 * spoken audio prompts, and live function trace, passing state and callbacks down to the UI panels.
 */
import { useMemo, useRef, useState } from "react";
import {
  type BlockReason,
  type CallingHoursRule,
  DEFAULT_DEVICE_ID,
  DEFAULT_FAMILY_ID,
  INITIAL_MISSED_CALL_MENU_STATE,
  InMemoryRepository,
  type MissedCallMenuState,
  type PermissionStatus,
  type PhoneAction,
  ROWAN_INTRO_SCRIPT,
  SIBLING_DEVICE_ID,
  type SpeedDialSlot,
  TinThimbleService,
  reduceMissedCallMenu,
} from "@tin-thimble/core";
import {
  FunctionTracePanel,
  type TraceEntry,
  type TraceStep,
} from "./components/FunctionTracePanel";
import { ParentPanel } from "./components/ParentPanel";
import {
  type AppMode,
  type IncomingRingState,
  PhonePanel,
} from "./components/PhonePanel";
import {
  type ClockPreset,
  type GuidedScenarioId,
  SimulationBar,
} from "./components/SimulationBar";
import { formatMinutesLabel, formatTimeFromIso } from "./format";
import { speakCalmly, stopSpeaking } from "./speech";

const DAYTIME_DATE = new Date("2026-12-26T23:45:00.000Z"); // 3:45 PM PST
const QUIET_DATE = new Date("2026-12-27T06:30:00.000Z"); // 10:30 PM PST

let traceCounter = 0;

function buildFriendlyOutboundCaption(
  callerName: string,
  allowed: boolean,
  emergency: boolean,
  blockReason: BlockReason | null,
): string {
  if (emergency) {
    return "Emergency 911 simulated safely. Emergency calls always bypass contact and quiet-hours limits.";
  }
  if (allowed) {
    if (callerName === "Meet Rowan") {
      return ROWAN_INTRO_SCRIPT;
    }
    return `Calling ${callerName}… Connected!`;
  }
  switch (blockReason) {
    case "outside_calling_hours":
      return "It's quiet time right now. Try again during calling hours.";
    case "permission_revoked":
      return `You can't call ${callerName} right now. Ask a grown-up if you'd like to call them.`;
    case "contact_not_approved":
      return "That number isn't in your approved contacts. Ask a grown-up to add it first.";
    default:
      return "This phone is currently paused. Ask a grown-up for help.";
  }
}

export function App() {
  const serviceRef = useRef<TinThimbleService | null>(null);
  if (!serviceRef.current) {
    serviceRef.current = new TinThimbleService(new InMemoryRepository());
  }

  const [tick, setTick] = useState(0);
  const [mode, setMode] = useState<AppMode>("v2");
  const [activeDeviceId, setActiveDeviceId] = useState<string>(DEFAULT_DEVICE_ID);
  const [clockPreset, setClockPreset] = useState<ClockPreset>("daytime");
  const [handsetOffHook, setHandsetOffHook] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [volume, setVolume] = useState(0.85);
  const [dialBuffer, setDialBuffer] = useState("");
  const [activeCallLabel, setActiveCallLabel] = useState<string | null>(null);
  const [caption, setCaption] = useState(
    "Press the amber-lit Thimble button on the handset to hear missed calls, or push one of the 4 colored speed-dial pills.",
  );
  const [lastBlockReason, setLastBlockReason] = useState<BlockReason | null>(
    null,
  );
  const [incomingRing, setIncomingRing] = useState<IncomingRingState | null>(
    null,
  );
  const [menuState, setMenuState] = useState<MissedCallMenuState>(
    INITIAL_MISSED_CALL_MENU_STATE,
  );
  const [traces, setTraces] = useState<TraceEntry[]>([]);

  const simulatedNow = useMemo(() => {
    if (clockPreset === "daytime") return DAYTIME_DATE;
    if (clockPreset === "quiet") return QUIET_DATE;
    return new Date();
  }, [clockPreset, tick]);

  const service = serviceRef.current;
  const familyDevices = useMemo(
    () => service.listFamilyDevices(DEFAULT_FAMILY_ID),
    [service, tick],
  );
  const overview = useMemo(
    () => service.getDeviceOverview(activeDeviceId),
    [service, activeDeviceId, tick],
  );
  const calls = useMemo(
    () => service.listCallRecords(activeDeviceId),
    [service, activeDeviceId, tick],
  );
  const missedSummary = useMemo(
    () => service.getMissedCallGroups(activeDeviceId),
    [service, activeDeviceId, tick],
  );
  const eventsReport = useMemo(
    () => service.getDeviceEvents(activeDeviceId),
    [service, activeDeviceId, tick],
  );

  const simulatedClockLabel = formatTimeFromIso(
    simulatedNow.toISOString(),
    overview.callingHours.timezone,
  );

  function recordTrace(
    source: TraceEntry["source"],
    title: string,
    steps: TraceStep[],
  ) {
    traceCounter += 1;
    const timestamp = new Date().toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
    });
    const entry: TraceEntry = {
      id: `trace_${traceCounter}`,
      timestamp,
      source,
      title,
      steps,
    };
    setTraces((prev) => [entry, ...prev].slice(0, 20));
  }

  function announce(text: string, overrideVolume?: number) {
    setCaption(text);
    speakCalmly(text, voiceEnabled, overrideVolume ?? volume);
  }

  function refresh() {
    setTick((n) => n + 1);
  }

  function dispatchPhoneAction(
    action: PhoneAction,
    options?: {
      overrideDeviceId?: string;
      overrideNow?: Date;
      overrideService?: TinThimbleService;
      traceSource?: TraceEntry["source"];
      traceTitle?: string;
      prefixSteps?: TraceStep[];
    },
  ) {
    const svc = options?.overrideService ?? serviceRef.current!;
    const devId = options?.overrideDeviceId ?? activeDeviceId;
    const now = options?.overrideNow ?? simulatedNow;
    const tz = svc.getDeviceOverview(devId).callingHours.timezone;
    const steps: TraceStep[] = [...(options?.prefixSteps ?? [])];

    steps.push({
      layer: "ui",
      file: "apps/web/src/App.tsx",
      call: `dispatchPhoneAction({ type: "${action.type}" })`,
      result: `Dispatches typed PhoneAction for device "${devId}"`,
    });

    const logOpenEvent = action.type === "OPEN_MISSED_CALLS";
    const latestSummary = svc.getMissedCallGroups(devId, {
      logOpenEvent,
      now,
    });

    steps.push({
      layer: "service",
      file: "packages/core/src/service.ts",
      call: `getMissedCallGroups("${devId}", { logOpenEvent: ${logOpenEvent} })`,
      result: `buildMissedCallGroups() returned ${latestSummary.groups.length} caller group(s), ${latestSummary.totalUnheardCount} unheard${
        logOpenEvent ? " + logged missed_history_opened event" : ""
      }`,
    });

    const baseState =
      action.type === "OPEN_MISSED_CALLS"
        ? INITIAL_MISSED_CALL_MENU_STATE
        : menuState;

    const transition = reduceMissedCallMenu(
      baseState,
      action,
      latestSummary.groups,
      tz,
    );

    steps.push({
      layer: "reducer",
      file: "packages/core/src/missed-calls.ts",
      call: `reduceMissedCallMenu(state, "${action.type}", groups)`,
      result: `phase: "${baseState.phase}" → "${transition.state.phase}" (index ${transition.state.currentIndex})`,
    });

    if (transition.markHeardCallIds.length > 0) {
      svc.markMissedCallsHeard({
        deviceId: devId,
        callIds: transition.markHeardCallIds,
        now,
      });
      steps.push({
        layer: "storage",
        file: "packages/core/src/service.ts",
        call: `markMissedCallsHeard([${transition.markHeardCallIds.length} callId(s)])`,
        result: "Recorded missed_call_reviews + emitted missed_item_heard event",
      });
    }

    if (transition.playedVoicemailCallId) {
      svc.recordVoicemailPlayed({
        deviceId: devId,
        callId: transition.playedVoicemailCallId,
        now,
      });
      steps.push({
        layer: "storage",
        file: "packages/core/src/service.ts",
        call: `recordVoicemailPlayed("${transition.playedVoicemailCallId}")`,
        result: "Emitted voicemail_played event",
      });
    }

    if (transition.requestedCallbackCallId) {
      const cb = svc.requestCallback({
        deviceId: devId,
        callId: transition.requestedCallbackCallId,
        now,
      });

      steps.push({
        layer: "service",
        file: "packages/core/src/service.ts",
        call: `requestCallback({ callId: "${transition.requestedCallbackCallId}" })`,
        result: `Resolved live contact "${cb.callerName}" + logged callback_requested`,
      });

      steps.push({
        layer: "routing",
        file: "packages/core/src/routing.ts",
        call: `evaluateCallRouting({ direction: "outbound", now })`,
        result: cb.allowed
          ? "ALLOWED → persisted outbound CallRecord + callback_connected"
          : `BLOCKED (${cb.blockReason}) → persisted blocked CallRecord + callback_blocked`,
      });

      steps.push({
        layer: "speech",
        file: "apps/web/src/speech.ts",
        call: `speakCalmly("${cb.spokenMessage.slice(0, 56)}${cb.spokenMessage.length > 56 ? "…" : ""}")`,
        result: voiceEnabled ? "Spoken aloud via Web Speech API + captioned" : "Audio muted — shown in caption",
      });

      setLastBlockReason(cb.blockReason);
      if (cb.allowed) {
        setMenuState({
          ...transition.state,
          phase: "connected",
          prompt: cb.spokenMessage,
        });
        setHandsetOffHook(true);
        setActiveCallLabel(cb.callerName);
      } else {
        setMenuState({
          ...baseState,
          phase: "reviewing",
          prompt: cb.spokenMessage,
        });
        setActiveCallLabel(null);
      }
      announce(cb.spokenMessage);
      recordTrace(
        options?.traceSource ?? "child",
        options?.traceTitle ?? `Handset Action: ${action.type}`,
        steps,
      );
      refresh();
      return;
    }

    setMenuState(transition.state);
    if (action.type === "OPEN_MISSED_CALLS") {
      setHandsetOffHook(transition.state.phase === "reviewing");
      setActiveCallLabel(null);
      setDialBuffer("");
      setLastBlockReason(null);
    } else if (action.type === "HANG_UP") {
      stopSpeaking();
      setHandsetOffHook(false);
      setActiveCallLabel(null);
      setDialBuffer("");
      setLastBlockReason(null);
      setCaption(transition.state.prompt);
      recordTrace(
        options?.traceSource ?? "child",
        options?.traceTitle ?? "Handset Hung Up",
        steps,
      );
      refresh();
      return;
    }

    steps.push({
      layer: "speech",
      file: "apps/web/src/speech.ts",
      call: `speakCalmly("${transition.state.prompt.slice(0, 56)}${transition.state.prompt.length > 56 ? "…" : ""}")`,
      result: voiceEnabled ? "Spoken aloud via Web Speech API + captioned" : "Audio muted — shown in caption",
    });

    announce(transition.state.prompt);
    recordTrace(
      options?.traceSource ?? "child",
      options?.traceTitle ?? `Handset Action: ${action.type}`,
      steps,
    );
    refresh();
  }

  function handlePressThimbleButton() {
    if (mode === "v2") {
      dispatchPhoneAction(
        { type: "OPEN_MISSED_CALLS" },
        { traceSource: "child", traceTitle: "Pressed Thimble Button (V2 Missed Calls)" },
      );
    } else {
      setHandsetOffHook(true);
      setLastBlockReason(null);
      const msg =
        "Hello! This is V1 Baseline mode — missed calls are reviewed in the Parent Companion smartphone app. Switch to V2 above to hear missed calls right on the handset.";
      announce(msg);
      recordTrace("child", "Pressed Thimble Button (V1 Baseline)", [
        {
          layer: "ui",
          file: "apps/web/src/components/PhonePanel.tsx",
          call: "onPressThimbleButton() [mode = v1]",
          result: "V1 has no child missed-call menu — speaks baseline greeting",
        },
        {
          layer: "speech",
          file: "apps/web/src/speech.ts",
          call: "speakCalmly(v1Greeting)",
          result: "Played calm V1 notice",
        },
      ]);
    }
  }

  function handleAdjustVolume(delta: number) {
    const next = Math.round(Math.max(0.2, Math.min(1, volume + delta)) * 100) / 100;
    setVolume(next);
    announce(`Volume set to ${Math.round(next * 100)} percent.`, next);
    recordTrace("child", `Volume Rocker (${delta > 0 ? "+" : "−"})`, [
      {
        layer: "ui",
        file: "apps/web/src/components/PhonePanel.tsx",
        call: `onAdjustVolume(${delta})`,
        result: `Updated handset audio gain to ${Math.round(next * 100)}%`,
      },
      {
        layer: "speech",
        file: "apps/web/src/speech.ts",
        call: `speakCalmly("Volume set…", volume = ${next})`,
        result: "Spoken confirmation at new volume",
      },
    ]);
  }

  function handleToggleHandset() {
    if (handsetOffHook) {
      dispatchPhoneAction(
        { type: "HANG_UP" },
        { traceSource: "child", traceTitle: "Hung Up Handset on Cradle" },
      );
    } else {
      setHandsetOffHook(true);
      setLastBlockReason(null);
      announce(
        mode === "v2"
          ? "Dial tone ready. Push a colored speed-dial button, dial a number, or press the Thimble button for missed calls."
          : "Dial tone ready. Push a colored speed-dial button or dial a number.",
      );
      recordTrace("child", "Lifted Handset Off Cradle", [
        {
          layer: "ui",
          file: "apps/web/src/components/PhonePanel.tsx",
          call: "onToggleHandset()",
          result: "handsetOffHook = true (ready for dialing or speed dial)",
        },
      ]);
    }
  }

  function handleSpeedDial(
    slot: SpeedDialSlot,
    options?: {
      overrideDeviceId?: string;
      overrideService?: TinThimbleService;
      overrideNow?: Date;
      traceSource?: TraceEntry["source"];
      traceTitle?: string;
      prefixSteps?: TraceStep[];
    },
  ) {
    const svc = options?.overrideService ?? serviceRef.current!;
    const devId = options?.overrideDeviceId ?? activeDeviceId;
    const now = options?.overrideNow ?? simulatedNow;
    const result = svc.placeOutboundCall({
      deviceId: devId,
      slot,
      now,
    });
    setMenuState(INITIAL_MISSED_CALL_MENU_STATE);
    setHandsetOffHook(true);
    setDialBuffer("");
    setLastBlockReason(result.blockReason);
    setActiveCallLabel(result.allowed ? result.callerName : null);

    const spoken = buildFriendlyOutboundCaption(
      result.callerName,
      result.allowed,
      result.emergency,
      result.blockReason,
    );
    announce(spoken);

    recordTrace(
      options?.traceSource ?? "child",
      options?.traceTitle ?? `Speed Dial Slot ${slot}: ${result.callerName}`,
      [
        ...(options?.prefixSteps ?? []),
        {
          layer: "service",
          file: "packages/core/src/service.ts",
          call: `placeOutboundCall({ deviceId: "${devId}", slot: ${slot} })`,
          result: `Looked up speed_dial_assignments[slot=${slot}] → ${result.callerName}`,
        },
        {
          layer: "routing",
          file: "packages/core/src/routing.ts",
          call: `evaluateCallRouting({ direction: "outbound", target: "${result.callRecord.callerNumber}" })`,
          result: result.allowed
            ? "ALLOWED → call connected"
            : `BLOCKED (${result.blockReason})`,
        },
        {
          layer: "storage",
          file: "packages/core/src/repository.ts",
          call: `addCallRecord({ outcome: "${result.callRecord.outcome}" })`,
          result: `Saved CallRecord ${result.callRecord.id} (snapshot: "${result.callRecord.callerNameSnapshot}")`,
        },
        {
          layer: "speech",
          file: "apps/web/src/speech.ts",
          call: `speakCalmly("${spoken.slice(0, 56)}${spoken.length > 56 ? "…" : ""}")`,
          result: "Updated caption & browser TTS",
        },
      ],
    );
    refresh();
  }

  function handleDialNumber(explicitNumber?: string) {
    const target = (explicitNumber ?? dialBuffer).trim();
    if (!target) return;
    const result = service.placeOutboundCall({
      deviceId: activeDeviceId,
      phoneNumber: target,
      now: simulatedNow,
    });
    setMenuState(INITIAL_MISSED_CALL_MENU_STATE);
    setHandsetOffHook(true);
    setLastBlockReason(result.blockReason);
    setActiveCallLabel(result.allowed ? result.callerName : null);

    const spoken = buildFriendlyOutboundCaption(
      result.callerName,
      result.allowed,
      result.emergency,
      result.blockReason,
    );
    announce(spoken);

    recordTrace("child", `Dialed Number: ${target}`, [
      {
        layer: "service",
        file: "packages/core/src/service.ts",
        call: `placeOutboundCall({ deviceId, phoneNumber: "${target}" })`,
        result: result.emergency
          ? "Detected 911 emergency target"
          : `Directory lookup → ${result.callerName}`,
      },
      {
        layer: "routing",
        file: "packages/core/src/routing.ts",
        call: `evaluateCallRouting({ direction: "outbound", target: "${target}" })`,
        result: result.emergency
          ? "ALLOWED (emergency bypass skips contacts & quiet hours!)"
          : result.allowed
            ? "ALLOWED → call connected"
            : `BLOCKED (${result.blockReason})`,
      },
      {
        layer: "storage",
        file: "packages/core/src/repository.ts",
        call: `addCallRecord({ outcome: "${result.callRecord.outcome}" })`,
        result: `Saved outbound CallRecord ${result.callRecord.id}`,
      },
    ]);

    setDialBuffer("");
    refresh();
  }

  function handleKeypadDigit(digit: string) {
    if (mode === "v2" && menuState.phase === "reviewing") {
      if (digit === "1") {
        dispatchPhoneAction(
          { type: "CALL_BACK_CURRENT" },
          { traceSource: "child", traceTitle: "Keypad 1 → Call Back Current Caller" },
        );
        return;
      }
      if (digit === "2") {
        dispatchPhoneAction(
          { type: "NEXT_CALLER" },
          { traceSource: "child", traceTitle: "Keypad 2 → Next Missed Caller" },
        );
        return;
      }
      if (digit === "3") {
        dispatchPhoneAction(
          { type: "REPEAT_CURRENT" },
          { traceSource: "child", traceTitle: "Keypad 3 → Repeat Announcement" },
        );
        return;
      }
      if (digit === "4") {
        dispatchPhoneAction(
          { type: "PLAY_VOICEMAIL_NOTE" },
          { traceSource: "child", traceTitle: "Keypad 4 → Play Voicemail Message" },
        );
        return;
      }
    }

    if (digit === "#" && dialBuffer.trim()) {
      handleDialNumber();
      return;
    }

    const nextBuf = (dialBuffer + digit).slice(0, 12);
    setHandsetOffHook(true);
    setDialBuffer(nextBuf);

    if (nextBuf === "911") {
      handleDialNumber("911");
    }
  }

  function handleSimulateIncoming(input: {
    phoneNumber: string;
    callerName: string;
    mode: "ring" | "missed";
    voicemailText: string;
  }) {
    if (input.mode === "ring") {
      const probe = service.getDeviceOverview(activeDeviceId);
      const matched = probe.contacts.find(
        (c) => c.contact.phoneNumber === input.phoneNumber,
      );
      const canRing = matched && matched.permission?.status === "approved";

      if (!canRing) {
        const res = service.receiveInboundCall({
          deviceId: activeDeviceId,
          phoneNumber: input.phoneNumber,
          callerName: input.callerName,
          answered: false,
          now: simulatedNow,
        });
        setLastBlockReason(res.blockReason);
        setCaption(
          `Blocked incoming call from ${res.callerName} silently (logged in Parent smartphone app).`,
        );
        recordTrace("scenario", `Incoming Call Blocked: ${res.callerName}`, [
          {
            layer: "service",
            file: "packages/core/src/service.ts",
            call: `receiveInboundCall({ phoneNumber: "${input.phoneNumber}", answered: false })`,
            result: "Checked inbound caller before ringing handset",
          },
          {
            layer: "routing",
            file: "packages/core/src/routing.ts",
            call: `evaluateCallRouting({ direction: "inbound" })`,
            result: `BLOCKED (${res.blockReason}) — handset stays silent; logged for parent`,
          },
        ]);
        refresh();
        return;
      }

      setIncomingRing({
        phoneNumber: input.phoneNumber,
        callerName: matched.contact.name,
        hasVoicemail: Boolean(input.voicemailText.trim()),
        voicemailText: input.voicemailText.trim(),
      });
      announce(`Incoming call from ${matched.contact.name}.`);
      recordTrace("scenario", `Incoming Ring: ${matched.contact.name}`, [
        {
          layer: "routing",
          file: "packages/core/src/routing.ts",
          call: `preCheckInbound("${input.phoneNumber}")`,
          result: `Approved contact (${matched.contact.name}) — ringing handset`,
        },
      ]);
      return;
    }

    const res = service.receiveInboundCall({
      deviceId: activeDeviceId,
      phoneNumber: input.phoneNumber,
      callerName: input.callerName,
      answered: false,
      hasVoicemail: Boolean(input.voicemailText.trim()),
      voicemailText: input.voicemailText.trim() || null,
      now: simulatedNow,
    });
    setLastBlockReason(res.blockReason);
    setCaption(
      res.allowed
        ? mode === "v2"
          ? `Missed call from ${res.callerName} logged — the amber LED on the handset is now glowing.`
          : `Missed call from ${res.callerName} logged in the Parent smartphone app.`
        : `Blocked incoming call from ${res.callerName} (${res.blockReason}).`,
    );
    recordTrace("scenario", `Simulated Missed Inbound Call: ${res.callerName}`, [
      {
        layer: "service",
        file: "packages/core/src/service.ts",
        call: `receiveInboundCall({ phoneNumber: "${input.phoneNumber}", answered: false })`,
        result: `Routed inbound call (hasVoicemail: ${res.callRecord.hasVoicemail})`,
      },
      {
        layer: "routing",
        file: "packages/core/src/routing.ts",
        call: `evaluateCallRouting({ direction: "inbound" })`,
        result: res.allowed
          ? "ALLOWED → recorded as missed CallRecord"
          : `BLOCKED (${res.blockReason}) → recorded as blocked CallRecord`,
      },
    ]);
    refresh();
  }

  function handleAnswerIncoming() {
    if (!incomingRing) return;
    const res = service.receiveInboundCall({
      deviceId: activeDeviceId,
      phoneNumber: incomingRing.phoneNumber,
      callerName: incomingRing.callerName,
      answered: true,
      now: simulatedNow,
    });
    setIncomingRing(null);
    if (res.allowed) {
      setMenuState(INITIAL_MISSED_CALL_MENU_STATE);
      setHandsetOffHook(true);
      setActiveCallLabel(res.callerName);
      setLastBlockReason(null);
      announce(`Connected with ${res.callerName}.`);
    } else {
      setLastBlockReason(res.blockReason);
      announce("It's quiet time right now. This call was blocked.");
    }
    recordTrace("child", `Answered Incoming Call: ${res.callerName}`, [
      {
        layer: "service",
        file: "packages/core/src/service.ts",
        call: `receiveInboundCall({ phoneNumber: "${res.callRecord.callerNumber}", answered: true })`,
        result: res.allowed
          ? `Connected & persisted answered CallRecord ${res.callRecord.id}`
          : `Blocked (${res.blockReason})`,
      },
    ]);
    refresh();
  }

  function handleIgnoreIncoming() {
    if (!incomingRing) return;
    const res = service.receiveInboundCall({
      deviceId: activeDeviceId,
      phoneNumber: incomingRing.phoneNumber,
      callerName: incomingRing.callerName,
      answered: false,
      hasVoicemail: incomingRing.hasVoicemail,
      voicemailText: incomingRing.voicemailText || null,
      now: simulatedNow,
    });
    setIncomingRing(null);
    setLastBlockReason(res.blockReason);
    setCaption(
      res.allowed
        ? mode === "v2"
          ? `Missed call from ${res.callerName} recorded — press the Thimble button to hear it.`
          : `Missed call from ${res.callerName} recorded in the Parent smartphone app.`
        : `Incoming call from ${res.callerName} blocked during quiet hours.`,
    );
    recordTrace("child", `Let Ring to Missed: ${res.callerName}`, [
      {
        layer: "service",
        file: "packages/core/src/service.ts",
        call: `receiveInboundCall({ phoneNumber: "${res.callRecord.callerNumber}", answered: false })`,
        result: `Saved ${res.callRecord.outcome} CallRecord ${res.callRecord.id}`,
      },
    ]);
    refresh();
  }

  function resetFreshService(): TinThimbleService {
    stopSpeaking();
    const fresh = new TinThimbleService(new InMemoryRepository());
    serviceRef.current = fresh;
    setIncomingRing(null);
    setDialBuffer("");
    setActiveCallLabel(null);
    setLastBlockReason(null);
    setMenuState(INITIAL_MISSED_CALL_MENU_STATE);
    return fresh;
  }

  function handleRunScenario(scenario: GuidedScenarioId) {
    const fresh = resetFreshService();

    switch (scenario) {
      case "grandma_three_times": {
        setMode("v2");
        setActiveDeviceId(DEFAULT_DEVICE_ID);
        setClockPreset("daytime");
        fresh.receiveInboundCall({
          deviceId: DEFAULT_DEVICE_ID,
          phoneNumber: "555-0101",
          answered: false,
          now: new Date("2026-12-26T23:43:00.000Z"),
        });
        fresh.receiveInboundCall({
          deviceId: DEFAULT_DEVICE_ID,
          phoneNumber: "555-0101",
          answered: false,
          now: new Date("2026-12-26T23:44:00.000Z"),
        });
        dispatchPhoneAction(
          { type: "OPEN_MISSED_CALLS" },
          {
            overrideDeviceId: DEFAULT_DEVICE_ID,
            overrideNow: DAYTIME_DATE,
            overrideService: fresh,
            traceSource: "scenario",
            traceTitle: "Scenario 1: Grandma Called 3× (with Voicemail)",
            prefixSteps: [
              {
                layer: "storage",
                file: "packages/core/src/seed.ts",
                call: "new InMemoryRepository(createSeedDataset())",
                result: "Seeded Rivera family (1 missed Grandma + voicemail, 1 missed Sam)",
              },
              {
                layer: "service",
                file: "packages/core/src/service.ts",
                call: 'receiveInboundCall("555-0101", answered: false) × 2',
                result: "Added 2 more missed Grandma calls (4 individual rows in Parent Call Logs)",
              },
            ],
          },
        );
        return;
      }

      case "permission_revoked_callback": {
        setMode("v2");
        setActiveDeviceId(DEFAULT_DEVICE_ID);
        setClockPreset("daytime");
        fresh.setContactPermission(DEFAULT_DEVICE_ID, "cnt_grandma", "blocked");
        dispatchPhoneAction(
          { type: "OPEN_MISSED_CALLS" },
          {
            overrideDeviceId: DEFAULT_DEVICE_ID,
            overrideNow: DAYTIME_DATE,
            overrideService: fresh,
            traceSource: "scenario",
            traceTitle: "Scenario 2: Permission Revoked (Now press Keypad 1!)",
            prefixSteps: [
              {
                layer: "service",
                file: "packages/core/src/service.ts",
                call: 'setContactPermission(dev_kitchen_1, "cnt_grandma", "blocked")',
                result: "Revoked Grandma Rose while keeping her speed-dial slot & past missed call intact",
              },
            ],
          },
        );
        return;
      }

      case "quiet_hours_block": {
        setMode("v2");
        setActiveDeviceId(DEFAULT_DEVICE_ID);
        setClockPreset("quiet");
        dispatchPhoneAction(
          { type: "OPEN_MISSED_CALLS" },
          {
            overrideDeviceId: DEFAULT_DEVICE_ID,
            overrideNow: QUIET_DATE,
            overrideService: fresh,
            traceSource: "scenario",
            traceTitle: "Scenario 3: Quiet Hours Active (10:30 PM — Press 1 or dial 911)",
            prefixSteps: [
              {
                layer: "ui",
                file: "apps/web/src/App.tsx",
                call: 'setClockPreset("quiet") // 10:30 PM PST',
                result: "Simulated clock moved outside 7:00 AM–8:00 PM calling window",
              },
            ],
          },
        );
        return;
      }

      case "renamed_contact": {
        setMode("v2");
        setActiveDeviceId(DEFAULT_DEVICE_ID);
        setClockPreset("daytime");
        fresh.renameContact("cnt_grandma", "Nana Rose");
        dispatchPhoneAction(
          { type: "OPEN_MISSED_CALLS" },
          {
            overrideDeviceId: DEFAULT_DEVICE_ID,
            overrideNow: DAYTIME_DATE,
            overrideService: fresh,
            traceSource: "scenario",
            traceTitle: "Scenario 4: Renamed Contact Continuity",
            prefixSteps: [
              {
                layer: "service",
                file: "packages/core/src/service.ts",
                call: 'renameContact("cnt_grandma", "Nana Rose")',
                result: 'Updated contacts.name → "Nana Rose"; call_records.callerNameSnapshot stays "Grandma Rose"',
              },
            ],
          },
        );
        return;
      }

      case "sibling_permissions": {
        setMode("v2");
        setActiveDeviceId(SIBLING_DEVICE_ID);
        setClockPreset("daytime");
        dispatchPhoneAction(
          { type: "OPEN_MISSED_CALLS" },
          {
            overrideDeviceId: SIBLING_DEVICE_ID,
            overrideNow: DAYTIME_DATE,
            overrideService: fresh,
            traceSource: "scenario",
            traceTitle: "Scenario 5: Sibling Device (Maya's Room — Independent Rules)",
            prefixSteps: [
              {
                layer: "service",
                file: "packages/core/src/service.ts",
                call: 'getDeviceOverview("dev_bedroom_2")',
                result:
                  "Same family contacts table, but independent contact_permissions (Uncle Ben approved, Sam blocked), speed dials, and 7 PM bedtime",
              },
            ],
          },
        );
        return;
      }

      case "meet_rowan": {
        setClockPreset("daytime");
        handleSpeedDial(4, {
          overrideDeviceId: activeDeviceId,
          overrideService: fresh,
          overrideNow: DAYTIME_DATE,
          traceSource: "scenario",
          traceTitle: "Scenario 6: Speed Dial 4 (Meet Rowan)",
        });
        return;
      }
    }
  }

  function handleChangeDevice(nextDeviceId: string) {
    if (nextDeviceId === activeDeviceId) return;
    stopSpeaking();
    setActiveDeviceId(nextDeviceId);
    setHandsetOffHook(false);
    setActiveCallLabel(null);
    setDialBuffer("");
    setIncomingRing(null);
    setLastBlockReason(null);
    setMenuState(INITIAL_MISSED_CALL_MENU_STATE);

    const nextOverview = service.getDeviceOverview(nextDeviceId);
    const approvedNames = nextOverview.contacts
      .filter((c) => c.permission?.status === "approved")
      .map((c) => c.contact.name)
      .join(", ");
    setCaption(
      `Switched to ${nextOverview.device.name}. Notice its independent permissions, speed dials, calling hours, and missed calls!`,
    );
    recordTrace("scenario", `Switched Active Device → ${nextOverview.device.name}`, [
      {
        layer: "service",
        file: "packages/core/src/service.ts",
        call: `getDeviceOverview("${nextDeviceId}")`,
        result: `Loaded shared family contacts with per-device permissions (Approved: ${approvedNames})`,
      },
      {
        layer: "storage",
        file: "packages/core/src/repository.ts",
        call: `listSpeedDialsByDevice("${nextDeviceId}") + getCallingHoursRule("${nextDeviceId}")`,
        result: `Hours: ${formatMinutesLabel(nextOverview.callingHours.startMinuteOfDay)}–${formatMinutesLabel(nextOverview.callingHours.endMinuteOfDay)}`,
      },
    ]);
  }

  function handleResetDemo() {
    resetFreshService();
    setActiveDeviceId(DEFAULT_DEVICE_ID);
    setHandsetOffHook(false);
    setClockPreset("daytime");
    setCaption("Demo family reset to fresh seeded data.");
    setTraces([]);
    refresh();
  }

  function handleChangeMode(nextMode: AppMode) {
    setMode(nextMode);
    if (nextMode === "v1") {
      setMenuState(INITIAL_MISSED_CALL_MENU_STATE);
      setCaption(
        "Switched to V1 Baseline: missed calls live in the Parent smartphone app only.",
      );
    } else {
      setCaption(
        "Switched to V2: press the amber-lit Thimble button on the handset to hear grouped missed calls.",
      );
    }
    recordTrace("scenario", `Switched Mode → ${nextMode.toUpperCase()}`, [
      {
        layer: "ui",
        file: "apps/web/src/App.tsx",
        call: `setMode("${nextMode}")`,
        result:
          nextMode === "v2"
            ? "Enabled V2 Thimble missed-call button, amber LED, and Parent Events tab"
            : "Switched to V1 Baseline (missed calls visible in Parent App only)",
      },
    ]);
  }

  const currentMissedGroup =
    missedSummary.groups[
      Math.min(
        menuState.currentIndex,
        Math.max(0, missedSummary.groups.length - 1),
      )
    ] ?? null;

  return (
    <div className="app-shell">
      <header className="top-banner">
        <div>
          <div className="brand-row">
            <span className="brand-mark" aria-hidden="true">
              ◉
            </span>
            <h1>Tin Thimble</h1>
            <span className="version-pill">
              {mode === "v2" ? "V2 Evolution" : "V1 Baseline"}
            </span>
          </div>
          <p className="subtitle">
            Interactive side-by-side simulation: push buttons on the child's
            screen-free handset (left) while managing live controls in the
            Parent Companion app (right).
          </p>
        </div>
      </header>

      <SimulationBar
        mode={mode}
        clockPreset={clockPreset}
        simulatedClockLabel={simulatedClockLabel}
        devices={familyDevices}
        activeDeviceId={activeDeviceId}
        contacts={overview.contacts}
        onChangeMode={handleChangeMode}
        onChangeDevice={handleChangeDevice}
        onChangeClockPreset={setClockPreset}
        onSimulateIncoming={handleSimulateIncoming}
        onRunScenario={handleRunScenario}
        onResetDemo={handleResetDemo}
      />

      <main className="sim-stage-grid">
        <PhonePanel
          mode={mode}
          deviceName={overview.device.name}
          isSiblingTheme={activeDeviceId === SIBLING_DEVICE_ID}
          handsetOffHook={handsetOffHook}
          speakerOn={speakerOn}
          voiceEnabled={voiceEnabled}
          volume={volume}
          dialBuffer={dialBuffer}
          activeCallLabel={activeCallLabel}
          caption={caption}
          lastBlockReason={lastBlockReason}
          incomingRing={incomingRing}
          contacts={overview.contacts}
          missedMenuPhase={menuState.phase}
          currentMissedGroup={currentMissedGroup}
          totalMissedGroups={missedSummary.groups.length}
          totalUnheardCount={missedSummary.totalUnheardCount}
          onToggleHandset={handleToggleHandset}
          onToggleSpeaker={() => setSpeakerOn((s) => !s)}
          onToggleVoice={() => {
            if (voiceEnabled) stopSpeaking();
            setVoiceEnabled((v) => !v);
          }}
          onAdjustVolume={handleAdjustVolume}
          onPressThimbleButton={handlePressThimbleButton}
          onSpeedDial={(slot) => handleSpeedDial(slot)}
          onKeypadDigit={handleKeypadDigit}
          onClearDial={() => setDialBuffer("")}
          onDialNumber={() => handleDialNumber()}
          onAnswerIncoming={handleAnswerIncoming}
          onIgnoreIncoming={handleIgnoreIncoming}
        />

        <ParentPanel
          mode={mode}
          devices={familyDevices}
          activeDeviceId={activeDeviceId}
          overview={overview}
          calls={calls}
          events={eventsReport.events}
          metrics={eventsReport.metrics}
          simulatedNow={simulatedNow}
          simulatedClockLabel={simulatedClockLabel}
          onChangeDevice={handleChangeDevice}
          onAddContact={(input) => {
            const added = service.addContact({
              deviceId: activeDeviceId,
              name: input.name,
              phoneNumber: input.phoneNumber,
              relationship: input.relationship || null,
              initialStatus: input.initialStatus,
            });
            recordTrace("parent", `Added Contact: ${added.contact.name}`, [
              {
                layer: "service",
                file: "packages/core/src/service.ts",
                call: `addContact({ deviceId: "${activeDeviceId}", name: "${added.contact.name}" })`,
                result: `Created family Contact ${added.contact.id} + approved for ${overview.device.name}`,
              },
              {
                layer: "storage",
                file: "packages/core/src/repository.ts",
                call: "createContact() + upsertPermission()",
                result: "Persisted shared family contact + per-device permission row",
              },
            ]);
            refresh();
          }}
          onRenameContact={(contactId, newName) => {
            const updated = service.renameContact(contactId, newName);
            recordTrace("parent", `Renamed Contact → ${updated.name}`, [
              {
                layer: "service",
                file: "packages/core/src/service.ts",
                call: `renameContact("${contactId}", "${updated.name}")`,
                result:
                  "Updated shared contact name across all sibling devices; historical CallRecord snapshots remain immutable",
              },
            ]);
            refresh();
          }}
          onSetPermission={(contactId, status: PermissionStatus) => {
            const contact = overview.contacts.find(
              (c) => c.contact.id === contactId,
            )?.contact;
            service.setContactPermission(activeDeviceId, contactId, status);
            recordTrace(
              "parent",
              `${status === "approved" ? "Approved" : "Revoked"} ${contact?.name ?? contactId} on ${overview.device.name}`,
              [
                {
                  layer: "service",
                  file: "packages/core/src/service.ts",
                  call: `setContactPermission("${activeDeviceId}", "${contactId}", "${status}")`,
                  result: `Applies ONLY to ${overview.device.name}; sibling devices keep their own permissions`,
                },
                {
                  layer: "storage",
                  file: "packages/core/src/repository.ts",
                  call: `upsertPermission({ deviceId: "${activeDeviceId}", contactId: "${contactId}", status: "${status}" })`,
                  result: "Updated per-device contact_permissions record",
                },
              ],
            );
            refresh();
          }}
          onSetSpeedDial={(slot, contactId) => {
            const contact = overview.contacts.find(
              (c) => c.contact.id === contactId,
            )?.contact;
            service.setSpeedDial(activeDeviceId, slot, contactId);
            recordTrace(
              "parent",
              contactId
                ? `Assigned Speed Dial ${slot} → ${contact?.name ?? contactId} (${overview.device.name})`
                : `Cleared Speed Dial ${slot} (${overview.device.name})`,
              [
                {
                  layer: "service",
                  file: "packages/core/src/service.ts",
                  call: `setSpeedDial("${activeDeviceId}", ${slot}, ${contactId ? `"${contactId}"` : "null"})`,
                  result: "Updated speed_dial_assignments for this device independently of permissions & sibling devices",
                },
              ],
            );
            refresh();
          }}
          onUpdateCallingHours={(rule: CallingHoursRule) => {
            service.updateCallingHours(rule);
            recordTrace("parent", "Updated Calling Hours Rule", [
              {
                layer: "service",
                file: "packages/core/src/service.ts",
                call: `updateCallingHours({ enabled: ${rule.enabled}, ${formatMinutesLabel(rule.startMinuteOfDay)}–${formatMinutesLabel(rule.endMinuteOfDay)} })`,
                result: "Updated calling_hours_rules for live evaluateCallRouting() checks",
              },
            ]);
            refresh();
          }}
        />
      </main>

      <FunctionTracePanel traces={traces} onClear={() => setTraces([])} />
    </div>
  );
}
