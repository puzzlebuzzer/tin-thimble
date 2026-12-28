/**
 * Child-side physical Tin Thimble handset simulation (tabletop cradle, handset, Thimble button,
 * 4 colored speed-dial pills, keypad, speakerphone, volume rocker, and "What the Child Hears" caption).
 * Pure UI component that renders hardware state and forwards button presses up to App.tsx.
 */
import {
  type BlockReason,
  type ContactWithPermission,
  type MissedCallGroup,
  type MissedCallMenuPhase,
  type SpeedDialSlot,
} from "@tin-thimble/core";
import { humanizeBlockReason } from "../format";

export type AppMode = "v1" | "v2";

export interface IncomingRingState {
  phoneNumber: string;
  callerName: string;
  hasVoicemail: boolean;
  voicemailText: string;
}

export interface PhoneViewProps {
  mode: AppMode;
  deviceName: string;
  isSiblingTheme: boolean;
  handsetOffHook: boolean;
  speakerOn: boolean;
  voiceEnabled: boolean;
  volume: number;
  dialBuffer: string;
  activeCallLabel: string | null;
  caption: string;
  lastBlockReason: BlockReason | null;
  incomingRing: IncomingRingState | null;
  contacts: ContactWithPermission[];
  missedMenuPhase: MissedCallMenuPhase;
  currentMissedGroup: MissedCallGroup | null;
  totalMissedGroups: number;
  totalUnheardCount: number;
  onToggleHandset: () => void;
  onToggleSpeaker: () => void;
  onToggleVoice: () => void;
  onAdjustVolume: (delta: number) => void;
  onPressThimbleButton: () => void;
  onSpeedDial: (slot: SpeedDialSlot) => void;
  onKeypadDigit: (digit: string) => void;
  onClearDial: () => void;
  onDialNumber: () => void;
  onAnswerIncoming: () => void;
  onIgnoreIncoming: () => void;
}

const SPEED_DIAL_STYLES: Record<
  SpeedDialSlot,
  { className: string; symbol: string; colorName: string }
> = {
  1: { className: "sd-pill-1", symbol: "♥", colorName: "Terracotta" },
  2: { className: "sd-pill-2", symbol: "★", colorName: "Sage" },
  3: { className: "sd-pill-3", symbol: "☀", colorName: "Ochre" },
  4: { className: "sd-pill-4", symbol: "◆", colorName: "Slate" },
};

const KEYPAD_KEYS: Array<{ digit: string; letters: string }> = [
  { digit: "1", letters: "" },
  { digit: "2", letters: "ABC" },
  { digit: "3", letters: "DEF" },
  { digit: "4", letters: "GHI" },
  { digit: "5", letters: "JKL" },
  { digit: "6", letters: "MNO" },
  { digit: "7", letters: "PQRS" },
  { digit: "8", letters: "TUV" },
  { digit: "9", letters: "WXYZ" },
  { digit: "*", letters: "" },
  { digit: "0", letters: "+" },
  { digit: "#", letters: "" },
];

export function PhonePanel(props: PhoneViewProps) {
  const slotMap = new Map<SpeedDialSlot, ContactWithPermission>();
  for (const item of props.contacts) {
    if (item.speedDialSlot) {
      slotMap.set(item.speedDialSlot, item);
    }
  }

  const isReviewingMissed =
    props.mode === "v2" && props.missedMenuPhase === "reviewing";
  const hasUnheardIndicator = props.mode === "v2" && props.totalUnheardCount > 0;

  return (
    <section className="device-stage" aria-label="Child Tin Thimble Phone Simulation">
      <div className="stage-label-row">
        <div>
          <span className="eyebrow">Child Experience • Screen-Free Hardware</span>
          <h2 className="stage-title">{props.deviceName}</h2>
        </div>
        <div className="stage-controls">
          <button
            type="button"
            className={`pill-btn ${props.handsetOffHook ? "active" : ""}`}
            onClick={props.onToggleHandset}
          >
            {props.handsetOffHook ? "Hang Up Handset" : "Lift Handset"}
          </button>
          <button
            type="button"
            className={`pill-btn ${props.voiceEnabled ? "active" : ""}`}
            onClick={props.onToggleVoice}
            title="Toggle browser spoken voice"
          >
            {props.voiceEnabled ? "Audio On" : "Audio Muted"}
          </button>
        </div>
      </div>

      {/* Incoming Ringing Alert */}
      {props.incomingRing && (
        <div className="incoming-banner" role="alert">
          <div>
            <strong>Ringing: {props.incomingRing.callerName}</strong>
            <div className="muted-sm">Lift handset to answer, or let it ring to missed</div>
          </div>
          <div className="incoming-actions">
            <button
              type="button"
              className="btn-primary-sm"
              onClick={props.onAnswerIncoming}
            >
              Pick Up
            </button>
            <button
              type="button"
              className="btn-secondary-sm"
              onClick={props.onIgnoreIncoming}
            >
              Let Ring
            </button>
          </div>
        </div>
      )}

      {/* Physical Hardware Tabletop Stage */}
      <div className="hardware-desk">
        {/* Horizontal Base Cradle resting behind handset */}
        <button
          type="button"
          className={`phone-cradle ${props.handsetOffHook ? "cradle-empty" : "cradle-docked"} ${
            props.isSiblingTheme ? "sibling-theme" : ""
          }`}
          onClick={props.onToggleHandset}
          title={
            props.handsetOffHook
              ? "Click cradle to hang up handset"
              : "Click cradle to lift handset"
          }
          aria-label={
            props.handsetOffHook
              ? "Phone cradle — click to hang up handset"
              : "Phone cradle — click to pick up handset"
          }
        >
          <span className="cradle-inner" />
        </button>

        {/* Sculpted Vertical Handset Body (matching tinCanDevice.png layout) */}
        <div
          className={`handset-chassis ${
            props.handsetOffHook ? "lifted" : "docked"
          } ${props.incomingRing ? "ringing" : ""} ${
            props.isSiblingTheme ? "sibling-theme" : ""
          }`}
        >
          {/* Concave Circular Earpiece Cup */}
          <div className="earpiece-cup" aria-hidden="true">
            <div className="earpiece-grille">
              <span className="grille-row">• • •</span>
              <span className="grille-row">• • • • •</span>
              <span className="grille-row">• • • • •</span>
              <span className="grille-row">• • •</span>
            </div>
          </div>

          {/* Hardware status LED pinhole (matches small left pinhole below earpiece) */}
          <div className="led-row">
            <span
              className={`hardware-led ${
                hasUnheardIndicator
                  ? "amber-glow"
                  : props.handsetOffHook
                    ? "sage-lit"
                    : ""
              }`}
              title={
                hasUnheardIndicator
                  ? "Amber indicator: unheard missed calls"
                  : props.handsetOffHook
                    ? "Handset active"
                    : "Idle"
              }
            />
            <span className="hardware-brand-engrave">TIN THIMBLE</span>
          </div>

          {/* Recessed Keypad Well — Exact button layout from reference */}
          <div className="keypad-well">
            {/* TOP CLUSTER: Large Thimble Button (left) + 2x2 Colored Speed-Dial Pills (right) */}
            <div className="top-button-cluster">
              <button
                type="button"
                className={`hw-thimble-btn ${
                  hasUnheardIndicator ? "has-missed-glow" : ""
                } ${props.mode === "v1" ? "v1-muted-btn" : ""}`}
                onClick={props.onPressThimbleButton}
                title={
                  props.mode === "v2"
                    ? "Thimble Button — Press to hear missed calls"
                    : "Thimble Button — V1 status greeting (switch to V2 for Missed Calls)"
                }
              >
                {hasUnheardIndicator && (
                  <span className="thimble-led-dot" aria-hidden="true" />
                )}
                {/* Minimal friendly Thimble silhouette icon */}
                <svg
                  className="thimble-icon"
                  viewBox="0 0 36 36"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M11 26 L13 11 C13.3 8.5 15.3 7 18 7 C20.7 7 22.7 8.5 23 11 L25 26 Z"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                  />
                  <line
                    x1="9"
                    y1="26"
                    x2="27"
                    y2="26"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                  <circle cx="16" cy="14" r="1.2" fill="currentColor" />
                  <circle cx="20" cy="14" r="1.2" fill="currentColor" />
                  <circle cx="18" cy="18" r="1.2" fill="currentColor" />
                  <path
                    d="M15 21.5 C16.3 23 19.7 23 21 21.5"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
                <span className="hw-thimble-label">
                  {props.mode === "v2" ? "Missed" : "Hello"}
                </span>
              </button>

              {/* 2x2 Speed Dial Pill Grid */}
              <div className="hw-speed-dial-grid" aria-label="4 Speed Dial Buttons">
                {([1, 2, 3, 4] as SpeedDialSlot[]).map((slot) => {
                  const entry = slotMap.get(slot);
                  const style = SPEED_DIAL_STYLES[slot];
                  const isRevoked = entry?.permission?.status === "blocked";
                  return (
                    <button
                      key={slot}
                      type="button"
                      className={`hw-sd-pill ${style.className} ${
                        isRevoked ? "revoked-pill" : ""
                      }`}
                      onClick={() => props.onSpeedDial(slot)}
                      disabled={!entry}
                      title={
                        entry
                          ? `Speed Dial ${slot}: ${entry.contact.name}${
                              isRevoked ? " (Paused by parent)" : ""
                            }`
                          : `Speed Dial ${slot}: Unassigned`
                      }
                    >
                      <span className="hw-sd-symbol">{style.symbol}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3x4 Chunky Tactile Oval Keypad */}
            <div className="hw-keypad-grid">
              {KEYPAD_KEYS.map(({ digit, letters }) => {
                const menuHint =
                  isReviewingMissed && digit === "1"
                    ? "CALL"
                    : isReviewingMissed && digit === "2"
                      ? "NEXT"
                      : isReviewingMissed && digit === "3"
                        ? "AGAIN"
                        : isReviewingMissed && digit === "4"
                          ? "MSG"
                          : null;

                return (
                  <button
                    key={digit}
                    type="button"
                    className={`hw-key ${menuHint ? "hw-key-menu" : ""}`}
                    onClick={() => props.onKeypadDigit(digit)}
                    aria-label={
                      menuHint ? `Key ${digit} (${menuHint})` : `Key ${digit}`
                    }
                  >
                    <span className="hw-key-digit">{digit}</span>
                    <span className="hw-key-sub">
                      {menuHint ?? letters}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* BOTTOM ROW: Speakerphone Pill (left) + Volume - / + Rocker (right) */}
            <div className="hw-bottom-row">
              <button
                type="button"
                className={`hw-speaker-btn ${props.speakerOn ? "speaker-active" : ""}`}
                onClick={props.onToggleSpeaker}
                title={
                  props.speakerOn
                    ? "Speakerphone ON — click for private handset"
                    : "Speakerphone OFF — click to share audio aloud"
                }
                aria-pressed={props.speakerOn}
                aria-label="Toggle speakerphone"
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none">
                  <path
                    d="M4 9.5H8L13 5.5V18.5L8 14.5H4V9.5Z"
                    fill="currentColor"
                  />
                  {props.speakerOn && (
                    <>
                      <path
                        d="M16 9C17.2 10.2 17.2 13.8 16 15"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                      <path
                        d="M18.8 6.8C21 9.2 21 14.8 18.8 17.2"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                    </>
                  )}
                </svg>
              </button>

              <div className="hw-volume-rocker" role="group" aria-label="Volume">
                <button
                  type="button"
                  className="hw-vol-half"
                  onClick={() => props.onAdjustVolume(-0.2)}
                  title={`Volume down (${Math.round(props.volume * 100)}%)`}
                  aria-label="Volume down"
                >
                  −
                </button>
                <span className="hw-vol-divider" aria-hidden="true" />
                <button
                  type="button"
                  className="hw-vol-half"
                  onClick={() => props.onAdjustVolume(0.2)}
                  title={`Volume up (${Math.round(props.volume * 100)}%)`}
                  aria-label="Volume up"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {/* 5 Bottom Microphone Dots */}
          <div className="mic-dots" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
        </div>

        {/* Coiled Cord emerging from bottom of handset */}
        <svg
          className="coiled-cord-art"
          viewBox="0 0 260 44"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M130 2 L130 14 C130 28 112 36 96 28 C82 21 76 36 62 29 C48 22 42 37 28 29 C16 22 14 10 26 10"
            stroke="currentColor"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <path
            d="M130 2 L130 14 C130 28 112 36 96 28 C82 21 76 36 62 29 C48 22 42 37 28 29 C16 22 14 10 26 10"
            stroke="#f5efe6"
            strokeWidth="1.5"
            strokeDasharray="3 5"
            strokeLinecap="round"
            opacity="0.55"
          />
        </svg>
      </div>

      {/* Compact Speed-Dial Sticker Legend (like physical sticker sheet parents put next to the phone) */}
      <div className="sticker-legend" aria-label="Speed dial contact guide">
        {([1, 2, 3, 4] as SpeedDialSlot[]).map((slot) => {
          const entry = slotMap.get(slot);
          const style = SPEED_DIAL_STYLES[slot];
          const isRevoked = entry?.permission?.status === "blocked";
          return (
            <button
              key={slot}
              type="button"
              className="legend-chip"
              onClick={() => props.onSpeedDial(slot)}
              disabled={!entry}
            >
              <span className={`legend-dot ${style.className}`}>
                {style.symbol}
              </span>
              <span className="legend-name">
                {entry ? entry.contact.name : "Empty"}
              </span>
              {isRevoked && <span className="legend-paused">paused</span>}
            </button>
          );
        })}
      </div>

      {/* Subtle Dial Buffer Helper (appears when typing digits on the keypad) */}
      {!isReviewingMissed && props.dialBuffer && (
        <div className="dial-helper-bar">
          <span>
            Dialing: <code>{props.dialBuffer}</code>
          </span>
          <div className="dial-bar-actions">
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={props.onClearDial}
            >
              Clear
            </button>
            <button
              type="button"
              className="btn-primary-sm"
              onClick={props.onDialNumber}
            >
              Place Call
            </button>
          </div>
        </div>
      )}

      {/* Below-Hardware "What the Child Hears" Audio Caption Bubble */}
      <div className="hears-bubble" aria-live="polite">
        <div className="caption-header-row">
          <span className="caption-label">
            What the Child Hears • {props.speakerOn ? "Speakerphone" : "Earpiece"} • Vol{" "}
            {Math.round(props.volume * 100)}%
          </span>
          {props.activeCallLabel && (
            <span className="live-call-pill">Connected: {props.activeCallLabel}</span>
          )}
          {isReviewingMissed && props.currentMissedGroup && (
            <span className="menu-badge">
              Menu: 1 Call Back • 2 Next • 3 Repeat • 4 Msg
            </span>
          )}
        </div>
        <p className="caption-text">“{props.caption}”</p>
        {props.lastBlockReason && (
          <span className="status-chip blocked">
            {humanizeBlockReason(props.lastBlockReason)}
          </span>
        )}
      </div>
    </section>
  );
}
