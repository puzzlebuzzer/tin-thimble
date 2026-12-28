/**
 * Collapsible "Under the Hood" live function trace panel rendered below the simulations.
 * Displays the real step-by-step call chain across UI, packages/core service, routing gate,
 * V2 reducer, repository storage, and browser speech synthesis as each interaction runs.
 */
import { useState } from "react";

export type TraceLayer =
  | "ui"
  | "service"
  | "routing"
  | "reducer"
  | "storage"
  | "speech";

export interface TraceStep {
  layer: TraceLayer;
  file: string;
  call: string;
  result: string;
}

export interface TraceEntry {
  id: string;
  timestamp: string;
  source: "child" | "parent" | "scenario";
  title: string;
  steps: TraceStep[];
}

export interface FunctionTracePanelProps {
  traces: TraceEntry[];
  onClear: () => void;
}

const LAYER_LABELS: Record<TraceLayer, string> = {
  ui: "UI",
  service: "Service",
  routing: "Routing Gate",
  reducer: "V2 Reducer",
  storage: "Repository",
  speech: "Speech API",
};

const SOURCE_LABELS: Record<TraceEntry["source"], string> = {
  child: "Child Handset",
  parent: "Parent App",
  scenario: "Guided Scenario",
};

export function FunctionTracePanel(props: FunctionTracePanelProps) {
  const [open, setOpen] = useState(true);

  return (
    <section className="card trace-panel" aria-label="Live Function Trace">
      <div className="trace-header">
        <div className="trace-title-group">
          <span className="eyebrow">Under the Hood • Live Function Trace</span>
          <span className="trace-count">
            {props.traces.length}{" "}
            {props.traces.length === 1 ? "routine" : "routines"} captured
          </span>
        </div>
        <div className="trace-actions">
          {props.traces.length > 0 && (
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={props.onClear}
            >
              Clear Trace
            </button>
          )}
          <button
            type="button"
            className="btn-ghost-sm"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? "Hide Trace" : "Show Trace"}
          </button>
        </div>
      </div>

      {open && (
        <div className="trace-body">
          {props.traces.length === 0 ? (
            <p className="trace-empty">
              Click any button on the handset, toggle a switch in the Parent App,
              or launch a Guided Scenario above to watch the exact TypeScript
              function call chain run here.
            </p>
          ) : (
            <ol className="trace-list">
              {props.traces.map((entry, idx) => (
                <li
                  key={entry.id}
                  className={`trace-entry ${idx === 0 ? "latest" : ""}`}
                >
                  <div className="trace-entry-head">
                    <div className="trace-entry-left">
                      <span className={`source-tag ${entry.source}`}>
                        {SOURCE_LABELS[entry.source]}
                      </span>
                      <strong className="trace-entry-title">
                        {entry.title}
                      </strong>
                    </div>
                    <span className="muted-sm">{entry.timestamp}</span>
                  </div>

                  <ol className="trace-steps">
                    {entry.steps.map((step, stepIdx) => (
                      <li key={stepIdx} className="trace-step">
                        <span className={`layer-pill ${step.layer}`}>
                          {LAYER_LABELS[step.layer]}
                        </span>
                        <div className="trace-step-content">
                          <div className="trace-code-line">
                            <span className="trace-file">{step.file}</span>
                            <span className="trace-arrow">→</span>
                            <code className="trace-call">{step.call}</code>
                          </div>
                          <div className="trace-result">{step.result}</div>
                        </div>
                      </li>
                    ))}
                  </ol>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
