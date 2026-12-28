/**
 * Collapsible demo control bar above the side-by-side simulations.
 * Provides the V1/V2 mode switch, 5 one-click guided scenarios, simulated time-of-day toggles,
 * manual incoming call triggers, and a demo data reset button.
 */
import { useState } from "react";
import type { ContactWithPermission, Device } from "@tin-thimble/core";
import type { AppMode } from "./PhonePanel";

export type ClockPreset = "daytime" | "quiet" | "live";

export type GuidedScenarioId =
  | "grandma_three_times"
  | "permission_revoked_callback"
  | "quiet_hours_block"
  | "renamed_contact"
  | "meet_rowan"
  | "sibling_permissions";

export interface SimulationBarProps {
  mode: AppMode;
  clockPreset: ClockPreset;
  simulatedClockLabel: string;
  devices: Device[];
  activeDeviceId: string;
  contacts: ContactWithPermission[];
  onChangeMode: (mode: AppMode) => void;
  onChangeDevice: (deviceId: string) => void;
  onChangeClockPreset: (preset: ClockPreset) => void;
  onSimulateIncoming: (input: {
    phoneNumber: string;
    callerName: string;
    mode: "ring" | "missed";
    voicemailText: string;
  }) => void;
  onRunScenario: (scenario: GuidedScenarioId) => void;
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
          <div className="mode-switch" role="group" aria-label="V1 or V2 mode">
            <button
              type="button"
              className={`mode-btn ${props.mode === "v1" ? "active" : ""}`}
              onClick={() => props.onChangeMode("v1")}
            >
              V1 Baseline
            </button>
            <button
              type="button"
              className={`mode-btn ${props.mode === "v2" ? "active" : ""}`}
              onClick={() => props.onChangeMode("v2")}
            >
              V2 Missed Calls
            </button>
          </div>
          <div className="mode-switch" role="group" aria-label="Active sibling phone">
            {props.devices.map((dev) => (
              <button
                key={dev.id}
                type="button"
                className={`mode-btn ${props.activeDeviceId === dev.id ? "active sibling-active" : ""}`}
                onClick={() => props.onChangeDevice(dev.id)}
              >
                {dev.name.replace(" Tin Thimble", "").replace(" Thimble", "")}
              </button>
            ))}
          </div>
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
          {/* 1-Click Guided Demo Scenarios */}
          <div className="sim-group">
            <div className="section-label">1-Click Guided Demo Scenarios</div>
            <div className="pill-row">
              <button
                type="button"
                className="scenario-btn"
                onClick={() => props.onRunScenario("grandma_three_times")}
              >
                1. Grandma Called 3× (Voicemail)
              </button>
              <button
                type="button"
                className="scenario-btn"
                onClick={() => props.onRunScenario("permission_revoked_callback")}
              >
                2. Permission Revoked Callback
              </button>
              <button
                type="button"
                className="scenario-btn"
                onClick={() => props.onRunScenario("quiet_hours_block")}
              >
                3. Quiet Hours Block
              </button>
              <button
                type="button"
                className="scenario-btn"
                onClick={() => props.onRunScenario("renamed_contact")}
              >
                4. Renamed Contact Continuity
              </button>
              <button
                type="button"
                className="scenario-btn"
                onClick={() => props.onRunScenario("sibling_permissions")}
              >
                5. Sibling Per-Device Rules
              </button>
              <button
                type="button"
                className="scenario-btn accent"
                onClick={() => props.onRunScenario("meet_rowan")}
              >
                6. Speed Dial 4: Meet Rowan
              </button>
            </div>
          </div>

          <div className="sim-row-two">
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
        </div>
      )}
    </section>
  );
}
