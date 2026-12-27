import { useState } from "react";
import {
  type CallRecord,
  type CallingHoursRule,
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

export interface ParentPanelProps {
  overview: DeviceOverview;
  calls: CallRecord[];
  simulatedNow: Date;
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

type ParentTab = "calls" | "contacts" | "hours";

export function ParentPanel(props: ParentPanelProps) {
  const [tab, setTab] = useState<ParentTab>("calls");
  const [missedOnly, setMissedOnly] = useState(false);

  // Add contact state
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newRel, setNewRel] = useState("");

  // Rename state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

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
  }

  return (
    <section className="card parent-shell" aria-label="Parent Companion App">
      <div className="parent-header">
        <div>
          <span className="eyebrow">Parent Companion App</span>
          <h2>{props.overview.family.name}</h2>
          <p className="muted-sm">
            Managing <strong>{props.overview.device.name}</strong>
          </p>
        </div>
        <div
          className={`hours-pill ${currentlyAllowed ? "open" : "quiet"}`}
          title="Evaluated against the current simulated clock"
        >
          {currentlyAllowed ? "Calling Hours Open" : "Quiet Hours Active"}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "calls"}
          className={`tab-btn ${tab === "calls" ? "active" : ""}`}
          onClick={() => setTab("calls")}
        >
          Call Logs ({props.calls.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "contacts"}
          className={`tab-btn ${tab === "contacts" ? "active" : ""}`}
          onClick={() => setTab("contacts")}
        >
          Contacts & Permissions ({props.overview.contacts.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "hours"}
          className={`tab-btn ${tab === "hours" ? "active" : ""}`}
          onClick={() => setTab("hours")}
        >
          Calling Hours
        </button>
      </div>

      {/* TAB 1: Call Logs */}
      {tab === "calls" && (
        <div className="tab-body">
          <div className="filter-row">
            <button
              type="button"
              className={`pill-btn ${!missedOnly ? "active" : ""}`}
              onClick={() => setMissedOnly(false)}
            >
              All Calls ({props.calls.length})
            </button>
            <button
              type="button"
              className={`pill-btn ${missedOnly ? "active" : ""}`}
              onClick={() => setMissedOnly(true)}
            >
              Missed Only ({missedCount})
            </button>
          </div>

          {visibleCalls.length === 0 ? (
            <p className="empty-state">No calls match this filter yet.</p>
          ) : (
            <ul className="call-log-list">
              {visibleCalls.map((call) => {
                const liveName = call.contactId
                  ? contactNameById.get(call.contactId)
                  : null;
                const renamed =
                  liveName && liveName !== call.callerNameSnapshot;

                return (
                  <li key={call.id} className="call-log-item">
                    <div className="call-log-top">
                      <div>
                        <span className="call-direction">
                          {call.direction === "inbound" ? "↙ Inbound" : "↗ Outbound"}
                        </span>
                        <strong className="call-caller">
                          {call.callerNameSnapshot}
                        </strong>
                        {renamed && (
                          <span className="renamed-tag">
                            now {liveName}
                          </span>
                        )}
                        <span className="muted-sm"> • {call.callerNumber}</span>
                      </div>
                      <span className={`status-chip ${call.outcome}`}>
                        {call.outcome}
                      </span>
                    </div>

                    <div className="call-log-meta">
                      <span>
                        {formatTimeFromIso(
                          call.startedAt,
                          props.overview.callingHours.timezone,
                        )}
                      </span>
                      <span>Duration: {formatDuration(call.durationSeconds)}</span>
                      {call.blockReason && (
                        <span className="block-reason-text">
                          Reason: {humanizeBlockReason(call.blockReason)}
                        </span>
                      )}
                    </div>

                    {call.hasVoicemail && (
                      <div className="voicemail-box">
                        <span className="voicemail-badge">Voicemail Note</span>
                        <span>
                          {call.voicemailText ?? "Left a short voice message."}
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
      {tab === "contacts" && (
        <div className="tab-body">
          <form className="add-contact-form" onSubmit={handleAddContactSubmit}>
            <input
              type="text"
              placeholder="Contact name (e.g., Aunt Maya)"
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
              placeholder="Relation (optional)"
              value={newRel}
              onChange={(e) => setNewRel(e.target.value)}
            />
            <button type="submit" className="btn-primary-sm">
              Add Approved
            </button>
          </form>

          <ul className="contact-list">
            {props.overview.contacts.map(({ contact, permission, speedDialSlot }) => {
              const isApproved = permission?.status === "approved";
              const isEditing = editingId === contact.id;

              return (
                <li key={contact.id} className="contact-item">
                  <div className="contact-main">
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
                              props.onRenameContact(contact.id, editingName.trim());
                            }
                            setEditingId(null);
                          }}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className="btn-ghost-sm"
                          onClick={() => setEditingId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="contact-name-row">
                        <strong>{contact.name}</strong>
                        {contact.relationship && (
                          <span className="muted-sm">({contact.relationship})</span>
                        )}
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
                    <div className="muted-sm">{contact.phoneNumber}</div>
                  </div>

                  <div className="contact-controls">
                    <label className="slot-select-label">
                      <span>Speed Dial</span>
                      <select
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
                        <option value="">None</option>
                        <option value="1">Slot 1</option>
                        <option value="2">Slot 2</option>
                        <option value="3">Slot 3</option>
                        <option value="4">Slot 4</option>
                      </select>
                    </label>

                    <button
                      type="button"
                      className={`perm-toggle ${isApproved ? "approved" : "blocked"}`}
                      onClick={() =>
                        props.onSetPermission(
                          contact.id,
                          isApproved ? "blocked" : "approved",
                        )
                      }
                    >
                      {isApproved ? "Approved" : "Revoked"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* TAB 3: Calling Hours */}
      {tab === "hours" && (
        <div className="tab-body hours-panel">
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={props.overview.callingHours.enabled}
              onChange={(e) =>
                props.onUpdateCallingHours({
                  ...props.overview.callingHours,
                  enabled: e.target.checked,
                })
              }
            />
            <span>
              <strong>Enforce Calling Hours</strong> — calls outside this window
              are automatically blocked (except 911).
            </span>
          </label>

          <div className="hours-inputs">
            <label>
              <span>Start Time</span>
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
              <span>End Time</span>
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
            Active window:{" "}
            <strong>
              {formatMinutesLabel(props.overview.callingHours.startMinuteOfDay)} –{" "}
              {formatMinutesLabel(props.overview.callingHours.endMinuteOfDay)}
            </strong>{" "}
            ({props.overview.callingHours.timezone})
          </div>
        </div>
      )}
    </section>
  );
}
