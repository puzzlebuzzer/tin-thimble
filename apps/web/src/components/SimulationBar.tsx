import { useState } from "react";
import type { ContactWithPermission } from "@tin-thimble/core";

export type ClockPreset = "daytime" | "quiet" | "live";

export interface SimulationBarProps {
  clockPreset: ClockPreset;
  simulatedClockLabel: string;
  contacts: ContactWithPermission[];
  onChangeClockPreset: (preset: ClockPreset) => void;
  onSimulateIncoming: (input: {
    phoneNumber: string;
    callerName: string;
    mode: "ring" | "missed";
    voicemailText: string;
  }) => void;
  onResetDemo: () => void;
}

export function SimulationBar(props: SimulationBarProps) {
  const [open, setOpen] = useState(true);
  const [selectedCaller, setSelectedCaller] = useState("555-0101");
  const [voicemailText, setVoicemailText] = useState("");

  function resolveCallerName(phone: string): string {
    const match = props.contacts.find((c) => c.contact.phoneNumber === phone);
    return match ? match.contact.name : "Unknown Caller";
  }

  return (
    <section className="card sim-bar" aria-label="Simulation Controls">
      <div className="sim-bar-header">
        <div className="sim-title-row">
          <span className="eyebrow">Simulation Controls</span>
          <span className="clock-chip">Clock: {props.simulatedClockLabel}</span>
        </div>
        <div className="sim-header-actions">
          <button
            type="button"
            className="btn-ghost-sm"
            onClick={props.onResetDemo}
          >
            Reset Data
          </button>
          <button
            type="button"
            className="btn-ghost-sm"
            onClick={() => setOpen((o) => !o)}
          >
            {open ? "Collapse" : "Expand"}
          </button>
        </div>
      </div>

      {open && (
        <div className="sim-controls-grid">
          <div className="sim-group">
            <div className="section-label">Simulated Time of Day</div>
            <div className="pill-row">
              <button
                type="button"
                className={`pill-btn ${props.clockPreset === "daytime" ? "active" : ""}`}
                onClick={() => props.onChangeClockPreset("daytime")}
              >
                Daytime (3:45 PM)
              </button>
              <button
                type="button"
                className={`pill-btn ${props.clockPreset === "quiet" ? "active" : ""}`}
                onClick={() => props.onChangeClockPreset("quiet")}
              >
                Quiet Hours (10:30 PM)
              </button>
              <button
                type="button"
                className={`pill-btn ${props.clockPreset === "live" ? "active" : ""}`}
                onClick={() => props.onChangeClockPreset("live")}
              >
                Real Clock
              </button>
            </div>
          </div>

          <div className="sim-group sim-incoming">
            <div className="section-label">Simulate Incoming Call</div>
            <div className="incoming-form">
              <select
                value={selectedCaller}
                onChange={(e) => setSelectedCaller(e.target.value)}
                aria-label="Simulated caller"
              >
                {props.contacts.map(({ contact, permission }) => (
                  <option key={contact.id} value={contact.phoneNumber}>
                    {contact.name} ({permission?.status ?? "unapproved"})
                  </option>
                ))}
                <option value="555-0199">Unknown Caller (555-0199)</option>
              </select>
              <input
                type="text"
                placeholder="Optional voicemail note..."
                value={voicemailText}
                onChange={(e) => setVoicemailText(e.target.value)}
              />
              <button
                type="button"
                className="btn-secondary-sm"
                onClick={() =>
                  props.onSimulateIncoming({
                    phoneNumber: selectedCaller,
                    callerName: resolveCallerName(selectedCaller),
                    mode: "ring",
                    voicemailText,
                  })
                }
              >
                Ring Phone
              </button>
              <button
                type="button"
                className="btn-primary-sm"
                onClick={() => {
                  props.onSimulateIncoming({
                    phoneNumber: selectedCaller,
                    callerName: resolveCallerName(selectedCaller),
                    mode: "missed",
                    voicemailText,
                  });
                  setVoicemailText("");
                }}
              >
                Log Missed Call
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
