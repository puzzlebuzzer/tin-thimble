import { useMemo, useRef, useState } from "react";
import {
  type BlockReason,
  type CallingHoursRule,
  DEFAULT_DEVICE_ID,
  INITIAL_MISSED_CALL_MENU_STATE,
  InMemoryRepository,
  type MissedCallMenuState,
  type PermissionStatus,
  type PhoneAction,
  ROWAN_INTRO_SCRIPT,
  type SpeedDialSlot,
  TinThimbleService,
  reduceMissedCallMenu,
} from "@tin-thimble/core";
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
import { formatTimeFromIso } from "./format";
import { speakCalmly, stopSpeaking } from "./speech";

const DAYTIME_DATE = new Date("2026-12-26T23:45:00.000Z"); // 3:45 PM PST
const QUIET_DATE = new Date("2026-12-27T06:30:00.000Z"); // 10:30 PM PST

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
  const [clockPreset, setClockPreset] = useState<ClockPreset>("daytime");
  const [handsetOffHook, setHandsetOffHook] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [dialBuffer, setDialBuffer] = useState("");
  const [activeCallLabel, setActiveCallLabel] = useState<string | null>(null);
  const [caption, setCaption] = useState(
    "Press the amber-lit Thimble button to hear missed calls, or pick a speed-dial button.",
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

  const simulatedNow = useMemo(() => {
    if (clockPreset === "daytime") return DAYTIME_DATE;
    if (clockPreset === "quiet") return QUIET_DATE;
    return new Date();
  }, [clockPreset, tick]);

  const service = serviceRef.current;
  const overview = useMemo(
    () => service.getDeviceOverview(DEFAULT_DEVICE_ID),
    [service, tick],
  );
  const calls = useMemo(
    () => service.listCallRecords(DEFAULT_DEVICE_ID),
    [service, tick],
  );
  const missedSummary = useMemo(
    () => service.getMissedCallGroups(DEFAULT_DEVICE_ID),
    [service, tick],
  );
  const eventsReport = useMemo(
    () => service.getDeviceEvents(DEFAULT_DEVICE_ID),
    [service, tick],
  );

  function announce(text: string) {
    setCaption(text);
    speakCalmly(text, voiceEnabled);
  }

  function refresh() {
    setTick((n) => n + 1);
  }

  function dispatchPhoneAction(
    action: PhoneAction,
    overrideNow?: Date,
    overrideService?: TinThimbleService,
  ) {
    const svc = overrideService ?? serviceRef.current!;
    const now = overrideNow ?? simulatedNow;
    const tz = svc.getDeviceOverview(DEFAULT_DEVICE_ID).callingHours.timezone;

    const latestSummary = svc.getMissedCallGroups(DEFAULT_DEVICE_ID, {
      logOpenEvent: action.type === "OPEN_MISSED_CALLS",
      now,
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

    if (transition.markHeardCallIds.length > 0) {
      svc.markMissedCallsHeard({
        deviceId: DEFAULT_DEVICE_ID,
        callIds: transition.markHeardCallIds,
        now,
      });
    }

    if (transition.playedVoicemailCallId) {
      svc.recordVoicemailPlayed({
        deviceId: DEFAULT_DEVICE_ID,
        callId: transition.playedVoicemailCallId,
        now,
      });
    }

    if (transition.requestedCallbackCallId) {
      const cb = svc.requestCallback({
        deviceId: DEFAULT_DEVICE_ID,
        callId: transition.requestedCallbackCallId,
        now,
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
        // Stay calmly in reviewing phase so the child can press 2 for next or hang up
        setMenuState({
          ...baseState,
          phase: "reviewing",
          prompt: cb.spokenMessage,
        });
        setActiveCallLabel(null);
      }
      announce(cb.spokenMessage);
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
      refresh();
      return;
    }

    announce(transition.state.prompt);
    refresh();
  }

  function handleToggleHandset() {
    if (handsetOffHook) {
      dispatchPhoneAction({ type: "HANG_UP" });
    } else {
      setHandsetOffHook(true);
      setLastBlockReason(null);
      announce(
        mode === "v2"
          ? "Ready to call. Press a speed-dial button, dial a number, or press Thimble for missed calls."
          : "Ready to call. Press a speed-dial button or dial a number.",
      );
    }
  }

  function handleSpeedDial(
    slot: SpeedDialSlot,
    overrideService?: TinThimbleService,
    overrideNow?: Date,
  ) {
    const svc = overrideService ?? serviceRef.current!;
    const now = overrideNow ?? simulatedNow;
    const result = svc.placeOutboundCall({
      deviceId: DEFAULT_DEVICE_ID,
      slot,
      now,
    });
    setMenuState(INITIAL_MISSED_CALL_MENU_STATE);
    setHandsetOffHook(true);
    setDialBuffer("");
    setLastBlockReason(result.blockReason);
    setActiveCallLabel(result.allowed ? result.callerName : null);
    announce(
      buildFriendlyOutboundCaption(
        result.callerName,
        result.allowed,
        result.emergency,
        result.blockReason,
      ),
    );
    refresh();
  }

  function handleKeypadDigit(digit: string) {
    if (mode === "v2" && menuState.phase === "reviewing") {
      if (digit === "1") {
        dispatchPhoneAction({ type: "CALL_BACK_CURRENT" });
        return;
      }
      if (digit === "2") {
        dispatchPhoneAction({ type: "NEXT_CALLER" });
        return;
      }
      if (digit === "3") {
        dispatchPhoneAction({ type: "REPEAT_CURRENT" });
        return;
      }
      if (digit === "4") {
        dispatchPhoneAction({ type: "PLAY_VOICEMAIL_NOTE" });
        return;
      }
    }
    setDialBuffer((buf) => (buf + digit).slice(0, 12));
  }

  function handleDialNumber() {
    if (!dialBuffer.trim()) return;
    const result = service.placeOutboundCall({
      deviceId: DEFAULT_DEVICE_ID,
      phoneNumber: dialBuffer,
      now: simulatedNow,
    });
    setMenuState(INITIAL_MISSED_CALL_MENU_STATE);
    setHandsetOffHook(true);
    setLastBlockReason(result.blockReason);
    setActiveCallLabel(result.allowed ? result.callerName : null);
    announce(
      buildFriendlyOutboundCaption(
        result.callerName,
        result.allowed,
        result.emergency,
        result.blockReason,
      ),
    );
    setDialBuffer("");
    refresh();
  }

  function handleSimulateIncoming(input: {
    phoneNumber: string;
    callerName: string;
    mode: "ring" | "missed";
    voicemailText: string;
  }) {
    if (input.mode === "ring") {
      const probe = service.getDeviceOverview(DEFAULT_DEVICE_ID);
      const matched = probe.contacts.find(
        (c) => c.contact.phoneNumber === input.phoneNumber,
      );
      const canRing = matched && matched.permission?.status === "approved";

      if (!canRing) {
        const res = service.receiveInboundCall({
          deviceId: DEFAULT_DEVICE_ID,
          phoneNumber: input.phoneNumber,
          callerName: input.callerName,
          answered: false,
          now: simulatedNow,
        });
        setLastBlockReason(res.blockReason);
        setCaption(
          `Blocked incoming call from ${res.callerName} silently (logged in Parent Companion).`,
        );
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
      return;
    }

    const res = service.receiveInboundCall({
      deviceId: DEFAULT_DEVICE_ID,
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
          ? `Missed call from ${res.callerName} logged — the amber Thimble indicator is now lit.`
          : `Missed call from ${res.callerName} logged in Parent Companion.`
        : `Blocked incoming call from ${res.callerName} (${res.blockReason}).`,
    );
    refresh();
  }

  function handleAnswerIncoming() {
    if (!incomingRing) return;
    const res = service.receiveInboundCall({
      deviceId: DEFAULT_DEVICE_ID,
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
    refresh();
  }

  function handleIgnoreIncoming() {
    if (!incomingRing) return;
    const res = service.receiveInboundCall({
      deviceId: DEFAULT_DEVICE_ID,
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
          ? `Missed call from ${res.callerName} recorded — press Thimble to hear it.`
          : `Missed call from ${res.callerName} recorded in Parent Companion.`
        : `Incoming call from ${res.callerName} blocked during quiet hours.`,
    );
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
        setClockPreset("daytime");
        // Seed already has 1 missed from Grandma + 1 from Sam -> add 2 more from Grandma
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
        dispatchPhoneAction({ type: "OPEN_MISSED_CALLS" }, DAYTIME_DATE, fresh);
        return;
      }

      case "permission_revoked_callback": {
        setMode("v2");
        setClockPreset("daytime");
        // Revoke Grandma Rose's permission after her missed call already occurred
        fresh.setContactPermission(DEFAULT_DEVICE_ID, "cnt_grandma", "blocked");
        dispatchPhoneAction({ type: "OPEN_MISSED_CALLS" }, DAYTIME_DATE, fresh);
        return;
      }

      case "quiet_hours_block": {
        setMode("v2");
        setClockPreset("quiet");
        dispatchPhoneAction({ type: "OPEN_MISSED_CALLS" }, QUIET_DATE, fresh);
        return;
      }

      case "renamed_contact": {
        setMode("v2");
        setClockPreset("daytime");
        fresh.renameContact("cnt_grandma", "Nana Rose");
        dispatchPhoneAction({ type: "OPEN_MISSED_CALLS" }, DAYTIME_DATE, fresh);
        return;
      }

      case "meet_rowan": {
        setClockPreset("daytime");
        handleSpeedDial(4, fresh, DAYTIME_DATE);
        return;
      }
    }
  }

  function handleResetDemo() {
    resetFreshService();
    setHandsetOffHook(false);
    setClockPreset("daytime");
    setCaption("Demo family reset to fresh seeded data.");
    refresh();
  }

  function handleChangeMode(nextMode: AppMode) {
    setMode(nextMode);
    if (nextMode === "v1") {
      setMenuState(INITIAL_MISSED_CALL_MENU_STATE);
      setCaption(
        "Switched to V1 Baseline: missed calls are managed in the Parent Companion app only.",
      );
    } else {
      setCaption(
        "Switched to V2: press the amber-lit Thimble button to hear grouped missed calls.",
      );
    }
  }

  const currentMissedGroup =
    missedSummary.groups[
      Math.min(menuState.currentIndex, Math.max(0, missedSummary.groups.length - 1))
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
            Calm, screen-free family landline prototype — toggle V1/V2 or try a
            guided scenario to hear the shared TypeScript routing & missed-call core.
          </p>
        </div>
      </header>

      <SimulationBar
        mode={mode}
        clockPreset={clockPreset}
        simulatedClockLabel={formatTimeFromIso(
          simulatedNow.toISOString(),
          overview.callingHours.timezone,
        )}
        contacts={overview.contacts}
        onChangeMode={handleChangeMode}
        onChangeClockPreset={setClockPreset}
        onSimulateIncoming={handleSimulateIncoming}
        onRunScenario={handleRunScenario}
        onResetDemo={handleResetDemo}
      />

      <main className="two-col-layout">
        <PhonePanel
          mode={mode}
          handsetOffHook={handsetOffHook}
          speakerOn={speakerOn}
          voiceEnabled={voiceEnabled}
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
          onOpenMissedCalls={() =>
            dispatchPhoneAction({ type: "OPEN_MISSED_CALLS" })
          }
          onSpeedDial={(slot) => handleSpeedDial(slot)}
          onKeypadDigit={handleKeypadDigit}
          onClearDial={() => setDialBuffer("")}
          onDialNumber={handleDialNumber}
          onAnswerIncoming={handleAnswerIncoming}
          onIgnoreIncoming={handleIgnoreIncoming}
        />

        <ParentPanel
          mode={mode}
          overview={overview}
          calls={calls}
          events={eventsReport.events}
          metrics={eventsReport.metrics}
          simulatedNow={simulatedNow}
          onAddContact={(input) => {
            service.addContact({
              deviceId: DEFAULT_DEVICE_ID,
              name: input.name,
              phoneNumber: input.phoneNumber,
              relationship: input.relationship || null,
              initialStatus: input.initialStatus,
            });
            refresh();
          }}
          onRenameContact={(contactId, newName) => {
            service.renameContact(contactId, newName);
            refresh();
          }}
          onSetPermission={(contactId, status: PermissionStatus) => {
            service.setContactPermission(DEFAULT_DEVICE_ID, contactId, status);
            refresh();
          }}
          onSetSpeedDial={(slot, contactId) => {
            service.setSpeedDial(DEFAULT_DEVICE_ID, slot, contactId);
            refresh();
          }}
          onUpdateCallingHours={(rule: CallingHoursRule) => {
            service.updateCallingHours(rule);
            refresh();
          }}
        />
      </main>
    </div>
  );
}
