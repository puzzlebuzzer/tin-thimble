import { useMemo, useRef, useState } from "react";
import {
  type BlockReason,
  type CallingHoursRule,
  DEFAULT_DEVICE_ID,
  InMemoryRepository,
  type PermissionStatus,
  ROWAN_INTRO_SCRIPT,
  type SpeedDialSlot,
  TinThimbleService,
} from "@tin-thimble/core";
import { ParentPanel } from "./components/ParentPanel";
import { type IncomingRingState, PhonePanel } from "./components/PhonePanel";
import { type ClockPreset, SimulationBar } from "./components/SimulationBar";
import { formatTimeFromIso } from "./format";
import { speakCalmly, stopSpeaking } from "./speech";

// Fixed Pacific-time reference points for deterministic quiet-hours testing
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
  const [clockPreset, setClockPreset] = useState<ClockPreset>("daytime");
  const [handsetOffHook, setHandsetOffHook] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [dialBuffer, setDialBuffer] = useState("");
  const [activeCallLabel, setActiveCallLabel] = useState<string | null>(null);
  const [caption, setCaption] = useState(
    "Pick up the handset or press a speed-dial button to place a call.",
  );
  const [lastBlockReason, setLastBlockReason] = useState<BlockReason | null>(
    null,
  );
  const [incomingRing, setIncomingRing] = useState<IncomingRingState | null>(
    null,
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

  function announce(text: string) {
    setCaption(text);
    speakCalmly(text, voiceEnabled);
  }

  function refresh() {
    setTick((n) => n + 1);
  }

  function handleToggleHandset() {
    if (handsetOffHook) {
      stopSpeaking();
      setHandsetOffHook(false);
      setActiveCallLabel(null);
      setDialBuffer("");
      setLastBlockReason(null);
      setCaption("Handset placed back on the cradle.");
    } else {
      setHandsetOffHook(true);
      setLastBlockReason(null);
      announce("Ready to call. Press a speed-dial button or dial a number.");
    }
  }

  function handleSpeedDial(slot: SpeedDialSlot) {
    const result = service.placeOutboundCall({
      deviceId: DEFAULT_DEVICE_ID,
      slot,
      now: simulatedNow,
    });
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

  function handleDialNumber() {
    if (!dialBuffer.trim()) return;
    const result = service.placeOutboundCall({
      deviceId: DEFAULT_DEVICE_ID,
      phoneNumber: dialBuffer,
      now: simulatedNow,
    });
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
      // Check if routing would even allow ringing
      const probe = service.getDeviceOverview(DEFAULT_DEVICE_ID);
      const matched = probe.contacts.find(
        (c) => c.contact.phoneNumber === input.phoneNumber,
      );
      const canRing =
        matched && matched.permission?.status === "approved";

      if (!canRing) {
        // Record blocked call immediately without ringing the child's phone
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
        ? `Missed call from ${res.callerName} logged in Parent Companion.`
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
        ? `Missed call from ${res.callerName} recorded in Parent Companion.`
        : `Incoming call from ${res.callerName} blocked during quiet hours.`,
    );
    refresh();
  }

  function handleResetDemo() {
    stopSpeaking();
    serviceRef.current = new TinThimbleService(new InMemoryRepository());
    setHandsetOffHook(false);
    setActiveCallLabel(null);
    setDialBuffer("");
    setIncomingRing(null);
    setLastBlockReason(null);
    setClockPreset("daytime");
    setCaption("Demo family reset to fresh V1 baseline data.");
    refresh();
  }

  return (
    <div className="app-shell">
      <header className="top-banner">
        <div>
          <div className="brand-row">
            <span className="brand-mark" aria-hidden="true">
              ◉
            </span>
            <h1>Tin Thimble</h1>
            <span className="version-pill">V1 Baseline</span>
          </div>
          <p className="subtitle">
            A calm, screen-free family landline prototype — shared TypeScript
            call-routing core + Parent Companion controls.
          </p>
        </div>
      </header>

      <SimulationBar
        clockPreset={clockPreset}
        simulatedClockLabel={formatTimeFromIso(
          simulatedNow.toISOString(),
          overview.callingHours.timezone,
        )}
        contacts={overview.contacts}
        onChangeClockPreset={setClockPreset}
        onSimulateIncoming={handleSimulateIncoming}
        onResetDemo={handleResetDemo}
      />

      <main className="two-col-layout">
        <PhonePanel
          handsetOffHook={handsetOffHook}
          speakerOn={speakerOn}
          voiceEnabled={voiceEnabled}
          dialBuffer={dialBuffer}
          activeCallLabel={activeCallLabel}
          caption={caption}
          lastBlockReason={lastBlockReason}
          incomingRing={incomingRing}
          contacts={overview.contacts}
          onToggleHandset={handleToggleHandset}
          onToggleSpeaker={() => setSpeakerOn((s) => !s)}
          onToggleVoice={() => {
            if (voiceEnabled) stopSpeaking();
            setVoiceEnabled((v) => !v);
          }}
          onSpeedDial={handleSpeedDial}
          onKeypadDigit={(digit) => setDialBuffer((buf) => (buf + digit).slice(0, 12))}
          onClearDial={() => setDialBuffer("")}
          onDialNumber={handleDialNumber}
          onAnswerIncoming={handleAnswerIncoming}
          onIgnoreIncoming={handleIgnoreIncoming}
        />

        <ParentPanel
          overview={overview}
          calls={calls}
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
