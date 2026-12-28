/**
 * Parent Companion smartphone app simulation (framed in a mobile bezel with bottom navigation).
 * Lets reviewers inspect call logs and V2 events, approve/revoke or rename contacts, assign speed dials,
 * and configure calling hours — forwarding all updates up to App.tsx.
 */
import { useState } from "react";
import {
  type CallEvent,
  type CallRecord,
  type CallingHoursRule,
  type Device,
  type DeviceEventMetrics,
  type DeviceOverview,
  type PermissionStatus,
  type SpeedDialSlot,
  isWithinCallingHours,
} from "@tin-thimble/core";
import {
  formatDuration,
  formatMinutesLabel,
  formatTimeFromIso,
  humanizeBlockReason,
  minutesToTimeInput,
  timeInputToMinutes,
} from "../format";
import type { AppMode } from "./PhonePanel";

export interface ParentPanelProps {
  mode: AppMode;
  devices: Device[];
  activeDeviceId: string;
  overview: DeviceOverview;
  calls: CallRecord[];
  events: CallEvent[];
  metrics: DeviceEventMetrics;
  simulatedNow: Date;
  simulatedClockLabel: string;
  onChangeDevice: (deviceId: string) => void;
  onAddContact: (input: {
    name: string;
    phoneNumber: string;
    relationship: string;
    initialStatus: PermissionStatus;
  }) => void;
  onRenameContact: (contactId: string, newName: string) => void;
  onSetPermission: (contactId: string, status: PermissionStatus) => void;
  onSetSpeedDial: (slot: SpeedDialSlot, contactId: string | null) => void;
  onUpdateCallingHours: (rule: CallingHoursRule) => void;
}

type ParentTab = "calls" | "contacts" | "hours" | "events";

const SLOT_DOT_CLASS: Record<SpeedDialSlot, string> = {
  1: "sd-pill-1",
  2: "sd-pill-2",
  3: "sd-pill-3",
  4: "sd-pill-4",
};

export function ParentPanel(props: ParentPanelProps) {
  const [tab, setTab] = useState<ParentTab>("calls");
  const [missedOnly, setMissedOnly] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);

  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newRel, setNewRel] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  const activeTab: ParentTab =
    props.mode === "v1" && tab === "events" ? "calls" : tab;

  const contactNameById = new Map(
    props.overview.contacts.map((c) => [c.contact.id, c.contact.name]),
  );

  const visibleCalls = missedOnly
    ? props.calls.filter((c) => c.direction === "inbound" && c.outcome === "missed")
    : props.calls;

  const missedCount = props.calls.filter(
    (c) => c.direction === "inbound" && c.outcome === "missed",
  ).length;

  const currentlyAllowed = isWithinCallingHours(
    props.overview.callingHours,
    props.simulatedNow,
  );

  function handleAddContactSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !newPhone.trim()) return;
    props.onAddContact({
      name: newName.trim(),
      phoneNumber: newPhone.trim(),
      relationship: newRel.trim(),
      initialStatus: "approved",
    });
    setNewName("");
    setNewPhone("");
    setNewRel("");
    setShowAddForm(false);
  }

  return (
    <section
      className="device-stage parent-stage"
      aria-label="Parent Companion Smartphone App Simulation"
    >
      <div className="stage-label-row">
        <div>
          <span className="eyebrow">Parent Experience • Mobile Companion App</span>
          <h2 className="stage-title">Parent Smartphone</h2>
        </div>
        <span className={`hours-pill ${currentlyAllowed ? "open" : "quiet"}`}>
          {currentlyAllowed ? "Calling Open" : "Quiet Hours"}
        </span>
      </div>

      {/* Realistic Smartphone Frame */}
      <div className="smartphone-bezel">
        {/* Hardware speaker/camera pill */}
        <div className="phone-status-bar">
          <span className="status-time">{props.simulatedClockLabel}</span>
          <span className="dynamic-island" aria-hidden="true" />
          <span className="status-icons" aria-hidden="true">
            5G • 94%
          </span>
        </div>

        {/* Mobile App Top Bar */}
        <div className="mobile-app-header">
          <div>
            <div className="mobile-app-brand">Tin Thimble Parent</div>
            <div className="mobile-app-sub">{props.overview.family.name}</div>
          </div>
          <span className="mobile-device-badge">
            <span className="online-dot" /> Online
          </span>
        </div>

        {/* Multi-device Family Selector inside Parent App */}
        <div className="mobile-device-switcher" role="group" aria-label="Select family phone">
          {props.devices.map((dev) => (
            <button
              key={dev.id}
              type="button"
              className={props.activeDeviceId === dev.id ? "active" : ""}
              onClick={() => props.onChangeDevice(dev.id)}
            >
              {dev.name}
            </button>
          ))}
        </div>

        {/* Scrollable Mobile Viewport */}
        <div className="mobile-viewport">
          {/* TAB 1: Call Logs */}
          {activeTab === "calls" && (
            <div className="mobile-pane">
              {props.mode === "v2" && (
                <div className="mobile-metrics-row">
                  <div className="mini-metric">
                    <strong>{props.metrics.missedHistoryOpens}</strong>
                    <span>Opens</span>
                  </div>
                  <div className="mini-metric">
                    <strong>{props.metrics.callbackAttempts}</strong>
                    <span>Callbacks</span>
                  </div>
                  <div className="mini-metric">
                    <strong>{props.metrics.callbacksConnected}</strong>
                    <span>Connected</span>
                  </div>
                  <div className="mini-metric">
                    <strong>{props.metrics.callbacksBlocked}</strong>
                    <span>Blocked</span>
                  </div>
                </div>
              )}

              <div className="segmented-control">
                <button
                  type="button"
                  className={!missedOnly ? "active" : ""}
                  onClick={() => setMissedOnly(false)}
                >
                  All ({props.calls.length})
                </button>
                <button
                  type="button"
                  className={missedOnly ? "active" : ""}
                  onClick={() => setMissedOnly(true)}
                >
                  Missed ({missedCount})
                </button>
              </div>

              {visibleCalls.length === 0 ? (
                <p className="empty-state">No calls in this view yet.</p>
              ) : (
                <ul className="mobile-list">
                  {visibleCalls.map((call) => {
                    const liveName = call.contactId
                      ? contactNameById.get(call.contactId)
                      : null;
                    const renamed =
                      liveName && liveName !== call.callerNameSnapshot;

                    return (
                      <li key={call.id} className="mobile-card">
                        <div className="call-log-top">
                          <div className="mobile-caller-line">
                            <span
                              className={`dir-icon ${call.direction}`}
                              title={call.direction}
                            >
                              {call.direction === "inbound" ? "↙" : "↗"}
                            </span>
                            <div>
                              <strong className="call-caller">
                                {call.callerNameSnapshot}
                              </strong>
                              {renamed && (
                                <span className="renamed-tag">now {liveName}</span>
                              )}
                              <div className="mobile-submeta">
                                {formatTimeFromIso(
                                  call.startedAt,
                                  props.overview.callingHours.timezone,
                                )}{" "}
                                • {call.callerNumber}
                                {call.durationSeconds > 0
                                  ? ` • ${formatDuration(call.durationSeconds)}`
                                  : ""}
                              </div>
                            </div>
                          </div>
                          <span className={`status-chip ${call.outcome}`}>
                            {call.outcome}
                          </span>
                        </div>

                        {call.blockReason && (
                          <div className="mobile-block-note">
                            Blocked: {humanizeBlockReason(call.blockReason)}
                          </div>
                        )}

                        {call.hasVoicemail && (
                          <div className="voicemail-box">
                            <span className="voicemail-badge">Voicemail</span>
                            <span>
                              {call.voicemailText ?? "Left a voice message."}
                            </span>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {/* TAB 2: Contacts & Permissions */}
          {activeTab === "contacts" && (
            <div className="mobile-pane">
              <div className="mobile-section-bar">
                <span className="section-label">Approved Directory</span>
                <button
                  type="button"
                  className="btn-primary-sm"
                  onClick={() => setShowAddForm((v) => !v)}
                >
                  {showAddForm ? "Cancel" : "+ New Contact"}
                </button>
              </div>

              {showAddForm && (
                <form className="mobile-add-form" onSubmit={handleAddContactSubmit}>
                  <input
                    type="text"
                    placeholder="Name (e.g., Aunt Maya)"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    required
                  />
                  <input
                    type="text"
                    placeholder="Phone (e.g., 555-0144)"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    required
                  />
                  <input
                    type="text"
                    placeholder="Relationship (optional)"
                    value={newRel}
                    onChange={(e) => setNewRel(e.target.value)}
                  />
                  <button type="submit" className="btn-primary-sm">
                    Save & Approve
                  </button>
                </form>
              )}

              <ul className="mobile-list">
                {props.overview.contacts.map(
                  ({ contact, permission, speedDialSlot }) => {
                    const isApproved = permission?.status === "approved";
                    const isEditing = editingId === contact.id;

                    return (
                      <li key={contact.id} className="mobile-card">
                        <div className="mobile-contact-top">
                          <div className="mobile-contact-info">
                            {isEditing ? (
                              <div className="rename-inline">
                                <input
                                  type="text"
                                  value={editingName}
                                  onChange={(e) => setEditingName(e.target.value)}
                                  aria-label="New contact name"
                                />
                                <button
                                  type="button"
                                  className="btn-primary-sm"
                                  onClick={() => {
                                    if (editingName.trim()) {
                                      props.onRenameContact(
                                        contact.id,
                                        editingName.trim(),
                                      );
                                    }
                                    setEditingId(null);
                                  }}
                                >
                                  Save
                                </button>
                              </div>
                            ) : (
                              <div className="contact-name-row">
                                {speedDialSlot && (
                                  <span
                                    className={`mini-slot-dot ${SLOT_DOT_CLASS[speedDialSlot]}`}
                                    title={`Speed Dial ${speedDialSlot}`}
                                  />
                                )}
                                <strong>{contact.name}</strong>
                                <button
                                  type="button"
                                  className="link-btn"
                                  onClick={() => {
                                    setEditingId(contact.id);
                                    setEditingName(contact.name);
                                  }}
                                >
                                  Rename
                                </button>
                              </div>
                            )}
                            <div className="mobile-submeta">
                              {contact.phoneNumber}
                              {contact.relationship
                                ? ` • ${contact.relationship}`
                                : ""}
                            </div>
                          </div>

                          {/* Native-style iOS Switch for instant Approve / Revoke */}
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isApproved}
                            aria-label={`Toggle approval for ${contact.name}`}
                            className={`ios-switch ${isApproved ? "on" : "off"}`}
                            onClick={() =>
                              props.onSetPermission(
                                contact.id,
                                isApproved ? "blocked" : "approved",
                              )
                            }
                          >
                            <span className="ios-switch-thumb" />
                          </button>
                        </div>

                        <div className="mobile-contact-bottom">
                          <span
                            className={`perm-status-text ${
                              isApproved ? "approved" : "blocked"
                            }`}
                          >
                            {isApproved
                              ? "Approved to call in & out"
                              : "Paused — calls blocked immediately"}
                          </span>

                          <select
                            className="mobile-slot-select"
                            aria-label={`Speed dial slot for ${contact.name}`}
                            value={speedDialSlot ?? ""}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (!val) {
                                if (speedDialSlot) {
                                  props.onSetSpeedDial(speedDialSlot, null);
                                }
                              } else {
                                props.onSetSpeedDial(
                                  Number(val) as SpeedDialSlot,
                                  contact.id,
                                );
                              }
                            }}
                          >
                            <option value="">No Speed Dial</option>
                            <option value="1">Button 1 (Terracotta)</option>
                            <option value="2">Button 2 (Sage)</option>
                            <option value="3">Button 3 (Ochre)</option>
                            <option value="4">Button 4 (Slate)</option>
                          </select>
                        </div>
                      </li>
                    );
                  },
                )}
              </ul>
            </div>
          )}

          {/* TAB 3: Calling Hours */}
          {activeTab === "hours" && (
            <div className="mobile-pane">
              <div className="mobile-card">
                <div className="mobile-contact-top">
                  <div>
                    <strong>Enforce Calling Hours</strong>
                    <div className="mobile-submeta">
                      Blocks non-emergency calls outside window (911 always works)
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={props.overview.callingHours.enabled}
                    className={`ios-switch ${
                      props.overview.callingHours.enabled ? "on" : "off"
                    }`}
                    onClick={() =>
                      props.onUpdateCallingHours({
                        ...props.overview.callingHours,
                        enabled: !props.overview.callingHours.enabled,
                      })
                    }
                  >
                    <span className="ios-switch-thumb" />
                  </button>
                </div>
              </div>

              <div className="mobile-card hours-card">
                <div className="hours-inputs">
                  <label>
                    <span>Opens At</span>
                    <input
                      type="time"
                      value={minutesToTimeInput(
                        props.overview.callingHours.startMinuteOfDay,
                      )}
                      onChange={(e) =>
                        props.onUpdateCallingHours({
                          ...props.overview.callingHours,
                          startMinuteOfDay: timeInputToMinutes(e.target.value),
                        })
                      }
                    />
                  </label>
                  <label>
                    <span>Quiet Hours Start</span>
                    <input
                      type="time"
                      value={minutesToTimeInput(
                        props.overview.callingHours.endMinuteOfDay,
                      )}
                      onChange={(e) =>
                        props.onUpdateCallingHours({
                          ...props.overview.callingHours,
                          endMinuteOfDay: timeInputToMinutes(e.target.value),
                        })
                      }
                    />
                  </label>
                </div>

                <div className="hours-summary">
                  Allowed window:{" "}
                  <strong>
                    {formatMinutesLabel(
                      props.overview.callingHours.startMinuteOfDay,
                    )}{" "}
                    –{" "}
                    {formatMinutesLabel(
                      props.overview.callingHours.endMinuteOfDay,
                    )}
                  </strong>
                  <div className="mobile-submeta">
                    Timezone: {props.overview.callingHours.timezone}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: V2 Events */}
          {activeTab === "events" && props.mode === "v2" && (
            <div className="mobile-pane">
              <div className="mobile-metrics-row">
                <div className="mini-metric">
                  <strong>{props.metrics.missedHistoryOpens}</strong>
                  <span>Opens</span>
                </div>
                <div className="mini-metric">
                  <strong>{props.metrics.itemsHeard}</strong>
                  <span>Heard</span>
                </div>
                <div className="mini-metric">
                  <strong>{props.metrics.voicemailsPlayed}</strong>
                  <span>Msgs</span>
                </div>
                <div className="mini-metric">
                  <strong>
                    {props.metrics.connectRate === null
                      ? "—"
                      : `${Math.round(props.metrics.connectRate * 100)}%`}
                  </strong>
                  <span>Connect</span>
                </div>
              </div>

              {props.events.length === 0 ? (
                <p className="empty-state">
                  Press the Thimble button on the handset to emit live V2 events.
                </p>
              ) : (
                <ul className="mobile-list">
                  {props.events.map((ev) => (
                    <li key={ev.id} className="mobile-card">
                      <div className="call-log-top">
                        <code className="event-type-code">{ev.eventType}</code>
                        <span className="mobile-submeta">
                          {formatTimeFromIso(
                            ev.occurredAt,
                            props.overview.callingHours.timezone,
                          )}
                        </span>
                      </div>
                      {ev.metadata && (
                        <div className="event-meta">
                          {JSON.stringify(ev.metadata)}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Pinned Mobile Bottom Navigation Bar */}
        <nav className="mobile-bottom-nav" aria-label="Parent app navigation">
          <button
            type="button"
            className={`nav-item ${activeTab === "calls" ? "active" : ""}`}
            onClick={() => setTab("calls")}
          >
            <span className="nav-icon" aria-hidden="true">
              ☎
            </span>
            <span>Calls</span>
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === "contacts" ? "active" : ""}`}
            onClick={() => setTab("contacts")}
          >
            <span className="nav-icon" aria-hidden="true">
              ☺
            </span>
            <span>Contacts</span>
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === "hours" ? "active" : ""}`}
            onClick={() => setTab("hours")}
          >
            <span className="nav-icon" aria-hidden="true">
              ◷
            </span>
            <span>Hours</span>
          </button>
          {props.mode === "v2" && (
            <button
              type="button"
              className={`nav-item ${activeTab === "events" ? "active" : ""}`}
              onClick={() => setTab("events")}
            >
              <span className="nav-icon" aria-hidden="true">
                ✦
              </span>
              <span>Events</span>
            </button>
          )}
        </nav>

        <div className="home-indicator" aria-hidden="true" />
      </div>
    </section>
  );
}
