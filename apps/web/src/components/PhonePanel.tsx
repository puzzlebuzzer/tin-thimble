import {
  type BlockReason,
  type ContactWithPermission,
  type SpeedDialSlot,
} from "@tin-thimble/core";
import { humanizeBlockReason } from "../format";

export interface IncomingRingState {
  phoneNumber: string;
  callerName: string;
  hasVoicemail: boolean;
  voicemailText: string;
}

export interface PhoneViewProps {
  handsetOffHook: boolean;
  speakerOn: boolean;
  voiceEnabled: boolean;
  dialBuffer: string;
  activeCallLabel: string | null;
  caption: string;
  lastBlockReason: BlockReason | null;
  incomingRing: IncomingRingState | null;
  contacts: ContactWithPermission[];
  onToggleHandset: () => void;
  onToggleSpeaker: () => void;
  onToggleVoice: () => void;
  onSpeedDial: (slot: SpeedDialSlot) => void;
  onKeypadDigit: (digit: string) => void;
  onClearDial: () => void;
  onDialNumber: () => void;
  onAnswerIncoming: () => void;
  onIgnoreIncoming: () => void;
}

const SPEED_DIAL_COLORS: Record<SpeedDialSlot, string> = {
  1: "sd-terracotta",
  2: "sd-sage",
  3: "sd-ochre",
  4: "sd-slate",
};

const KEYPAD_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];

export function PhonePanel(props: PhoneViewProps) {
  const slotMap = new Map<SpeedDialSlot, ContactWithPermission>();
  for (const item of props.contacts) {
    if (item.speedDialSlot) {
      slotMap.set(item.speedDialSlot, item);
    }
  }

  return (
    <section className="card phone-shell" aria-label="Tin Thimble Phone">
      <div className="phone-header">
        <div>
          <span className="eyebrow">Child Landline • V1 Baseline</span>
          <h2>Tin Thimble Handset</h2>
        </div>
        <div className="audio-toggles">
          <button
            type="button"
            className={`pill-btn ${props.speakerOn ? "active" : ""}`}
            onClick={props.onToggleSpeaker}
            title="Toggle speakerphone"
          >
            {props.speakerOn ? "Speaker On" : "Handset Private"}
          </button>
          <button
            type="button"
            className={`pill-btn ${props.voiceEnabled ? "active" : ""}`}
            onClick={props.onToggleVoice}
            title="Toggle Web Speech voice prompts"
          >
            {props.voiceEnabled ? "Voice On" : "Voice Muted"}
          </button>
        </div>
      </div>

      {/* Physical handset cradle toggle */}
      <div className="handset-row">
        <button
          type="button"
          className={`handset-btn ${props.handsetOffHook ? "off-hook" : "on-hook"}`}
          onClick={props.onToggleHandset}
        >
          <span className="handset-dot" />
          <span>
            {props.handsetOffHook
              ? props.activeCallLabel
                ? `On Call: ${props.activeCallLabel} — Hang Up`
                : "Handset Lifted — Hang Up"
              : "Pick Up Handset"}
          </span>
        </button>

        {/* Subtle coiled cord illustration */}
        <svg
          className="coiled-cord"
          viewBox="0 0 120 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M4 12 C 12 2, 20 2, 24 12 C 28 22, 36 22, 40 12 C 44 2, 52 2, 56 12 C 60 22, 68 22, 72 12 C 76 2, 84 2, 88 12 C 92 22, 100 22, 104 12 C 108 4, 114 4, 118 12"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {/* Incoming ringing banner */}
      {props.incomingRing && (
        <div className="incoming-banner" role="alert">
          <div>
            <strong>Incoming Call: {props.incomingRing.callerName}</strong>
            <div className="muted-sm">Phone is ringing gently…</div>
          </div>
          <div className="incoming-actions">
            <button
              type="button"
              className="btn-primary"
              onClick={props.onAnswerIncoming}
            >
              Answer
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={props.onIgnoreIncoming}
            >
              Let Ring (Miss)
            </button>
          </div>
        </div>
      )}

      {/* Calm live audio caption strip (not a phone screen — reviewer accessibility aid) */}
      <div className="caption-strip" aria-live="polite">
        <span className="caption-label">Audio Caption</span>
        <p className="caption-text">{props.caption}</p>
        {props.lastBlockReason && (
          <span className="status-chip blocked">
            {humanizeBlockReason(props.lastBlockReason)}
          </span>
        )}
      </div>

      {/* 4 Tactile Speed Dial Buttons */}
      <div className="speed-dial-section">
        <div className="section-label">Speed Dial Buttons</div>
        <div className="speed-dial-grid">
          {([1, 2, 3, 4] as SpeedDialSlot[]).map((slot) => {
            const entry = slotMap.get(slot);
            const isRevoked = entry?.permission?.status === "blocked";
            return (
              <button
                key={slot}
                type="button"
                className={`speed-dial-btn ${SPEED_DIAL_COLORS[slot]}`}
                onClick={() => props.onSpeedDial(slot)}
                disabled={!entry}
              >
                <span className="sd-slot">Slot {slot}</span>
                <span className="sd-name">
                  {entry ? entry.contact.name : "Unassigned"}
                </span>
                {isRevoked && <span className="sd-note">Paused by parent</span>}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tactile Keypad */}
      <div className="keypad-section">
        <div className="dial-bar">
          <span className="dial-buffer">
            {props.dialBuffer || "Dial a number (or 911)"}
          </span>
          <div className="dial-bar-actions">
            {props.dialBuffer && (
              <button
                type="button"
                className="btn-ghost-sm"
                onClick={props.onClearDial}
              >
                Clear
              </button>
            )}
            <button
              type="button"
              className="btn-primary-sm"
              onClick={props.onDialNumber}
              disabled={!props.dialBuffer}
            >
              Call
            </button>
          </div>
        </div>

        <div className="keypad-grid">
          {KEYPAD_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              className="keypad-btn"
              onClick={() => props.onKeypadDigit(key)}
            >
              {key}
            </button>
          ))}
        </div>
      </div>

      <p className="v1-note">
        <strong>V1 Baseline:</strong> No child-facing missed-call browser exists
        yet — missed calls are reviewed in the Parent Companion app on the right.
      </p>
    </section>
  );
}
