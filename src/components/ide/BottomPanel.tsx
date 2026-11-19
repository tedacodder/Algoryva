"use client";

import { useState } from "react";
import { Icon } from "@/components/Icon";
import type { RunView } from "./useRun";
import { LANGUAGE_LIST, type LanguageSpec } from "@/lib/ide/languages";
import { MAX_CODE_BYTES, MAX_STDIN_BYTES, utf8Bytes } from "@/lib/ide/limits";
import type { RunOutcome } from "@/lib/ide/run-contract";

export type PanelTab = "output" | "input" | "errors" | "environment";

type Props = {
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  view: RunView;
  stdin: string;
  onStdin: (value: string) => void;
  language: LanguageSpec;
  onCopyOutput: () => void;
  onClear: () => void;
};

const EXAMPLE_INPUT = "5\n1 2 3 4 5\n";

const STATUS_TEXT: Record<RunOutcome["status"], { text: string; tone: "ok" | "bad" | "warn" }> = {
  finished: { text: "Finished", tone: "ok" },
  compile_error: { text: "Compilation failed", tone: "bad" },
  runtime_error: { text: "Runtime error", tone: "bad" },
  time_limit: { text: "Time limit exceeded", tone: "warn" },
  memory_limit: { text: "Memory limit exceeded", tone: "warn" },
  output_limit: { text: "Output limit exceeded", tone: "warn" },
};

const TONE_CLASS = { ok: "chip-ok", bad: "chip-bad", warn: "chip-warn" } as const;

function OutputBlock({ title, text, tone }: { title: string; text: string; tone: "plain" | "bad" }) {
  return (
    <section aria-label={title} className={`rounded-ctl border p-3 ${tone === "bad" ? "border-bad/30 bg-bad/5" : "border-line bg-surface"}`}>
      <h3 className={`mb-2 text-[11px] font-semibold uppercase tracking-wider ${tone === "bad" ? "text-bad" : "text-muted"}`}>{title}</h3>
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words font-mono text-[13px] leading-relaxed text-fg">{text}</pre>
    </section>
  );
}

function RequestFailure({ code, message }: { code: string; message: string }) {
  const login = code === "unauthorized";
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-ctl border border-warn/30 bg-warn/5 p-3 text-sm">
      <p className="font-semibold text-fg">{code === "execution_not_configured" ? "Code execution is not enabled yet" : login ? "Log in to run code" : "The run did not start"}</p>
      <p className="text-soft">{message}</p>
      {login && <a href="/login" className="btn btn-secondary btn-sm w-fit">Log in</a>}
      <p className="font-mono text-[11px] text-muted">code: {code}</p>
    </div>
  );
}

function OutputTab({ view, onCopy }: { view: RunView; onCopy: () => void }) {
  if (view.phase === "idle") return <p className="text-sm text-muted">Nothing has run yet. Press Run (Ctrl+Enter) to execute the open file with the input from the Input tab.</p>;
  if (view.phase === "running") return <p role="status" className="flex items-center gap-2 text-sm text-soft"><Icon name="refresh" size={15} className="animate-spin" />Running on the server…</p>;
  if (view.phase === "failed") return <RequestFailure code={view.code} message={view.message} />;
  const { outcome } = view;
  const status = STATUS_TEXT[outcome.status];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-soft">
        <span className={`chip ${TONE_CLASS[status.tone]}`}>{status.text}</span>
        {outcome.exitCode !== null && <span>exit {outcome.exitCode}</span>}
        {outcome.timeMs !== null && <span>{outcome.timeMs} ms</span>}
        {outcome.memoryKb !== null && <span>{Math.round(outcome.memoryKb / 1024)} MB</span>}
        <button type="button" onClick={onCopy} className="btn btn-quiet btn-sm ml-auto h-7 text-xs"><Icon name="copy" size={13} />Copy output</button>
      </div>
      <OutputBlock title="stdout" text={outcome.stdout || "(no output)"} tone="plain" />
      {outcome.stderr && <OutputBlock title="stderr" text={outcome.stderr} tone="bad" />}
      {outcome.compileOutput && <OutputBlock title="compiler" text={outcome.compileOutput} tone="bad" />}
    </div>
  );
}

function ErrorsTab({ view }: { view: RunView }) {
  if (view.phase === "failed") return <RequestFailure code={view.code} message={view.message} />;
  if (view.phase !== "finished") return <p className="text-sm text-muted">No errors from the last run.</p>;
  const { outcome } = view;
  if (!outcome.stderr && !outcome.compileOutput) return <p className="text-sm text-muted">No errors from the last run.</p>;
  return (
    <div className="flex flex-col gap-3">
      {outcome.compileOutput && <OutputBlock title="compiler" text={outcome.compileOutput} tone="bad" />}
      {outcome.stderr && <OutputBlock title="stderr" text={outcome.stderr} tone="bad" />}
    </div>
  );
}

function InputTab({ stdin, onStdin }: { stdin: string; onStdin: (value: string) => void }) {
  const bytes = utf8Bytes(stdin);
  const over = bytes > MAX_STDIN_BYTES;
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex items-center justify-between gap-2 text-xs text-muted">
        <span>Passed to the program on standard input.</span>
        <button type="button" className="btn btn-quiet btn-sm h-7 text-xs" onClick={() => onStdin(EXAMPLE_INPUT)}>Insert example</button>
      </div>
      <textarea
        value={stdin}
        onChange={(event) => onStdin(event.target.value)}
        spellCheck={false}
        aria-label="Standard input"
        placeholder={"5\n1 2 3 4 5"}
        className="min-h-24 flex-1 resize-none rounded-ctl border border-line-strong bg-surface p-2.5 font-mono text-[13px] text-fg outline-none focus:border-brand"
      />
      <p className={`text-right text-[11px] ${over ? "text-bad" : "text-muted"}`}>{Math.ceil(bytes / 1024)} / {MAX_STDIN_BYTES / 1024} KiB</p>
    </div>
  );
}

function EnvironmentTab({ language }: { language: LanguageSpec }) {
  const rows: [string, string][] = [
    ["Open file language", `${language.label} (${language.version})`],
    ["Source size limit", `${MAX_CODE_BYTES / 1024} KiB`],
    ["Input size limit", `${MAX_STDIN_BYTES / 1024} KiB`],
    ["Supported languages", LANGUAGE_LIST.map((l) => l.label).join(", ")],
    ["Running code", "Requires sign-in. Enabled per server; the first run reports whether the server can execute code."],
    ["Storage", "Your files and input are saved in this browser only."],
  ];
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
      {rows.map(([term, detail]) => (
        <div key={term} className="contents">
          <dt className="font-semibold text-soft">{term}</dt>
          <dd className="text-fg">{detail}</dd>
        </div>
      ))}
    </dl>
  );
}

const TABS: { id: PanelTab; label: string }[] = [
  { id: "output", label: "Output" },
  { id: "input", label: "Input" },
  { id: "errors", label: "Errors" },
  { id: "environment", label: "Environment" },
];

/** The bottom dock: output, stdin, errors and environment facts. Each tab shows only what is real. */
export function BottomPanel({ tab, onTab, view, stdin, onStdin, language, onCopyOutput, onClear }: Props) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-bg">
      <div role="tablist" aria-label="Output panels" className="flex h-9 shrink-0 items-center justify-between border-b border-line bg-surface px-2">
        <div className="flex h-full items-center gap-1">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => onTab(item.id)}
              className={`h-full border-b-2 px-3 text-xs font-semibold ${tab === item.id ? "border-brand text-brand" : "border-transparent text-muted hover:text-fg"}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        {tab === "output" && view.phase !== "idle" && view.phase !== "running" && (
          confirming ? (
            <span className="flex items-center gap-2 text-xs">
              Clear output?
              <button type="button" className="btn btn-danger btn-sm h-7 text-xs" onClick={() => { onClear(); setConfirming(false); }}>Clear</button>
              <button type="button" className="btn btn-quiet btn-sm h-7 text-xs" onClick={() => setConfirming(false)}>Keep</button>
            </span>
          ) : (
            <button type="button" className="btn btn-quiet btn-sm h-7 text-xs" onClick={() => setConfirming(true)}>Clear</button>
          )
        )}
      </div>
      <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto p-3">
        {tab === "output" && <OutputTab view={view} onCopy={onCopyOutput} />}
        {tab === "input" && <InputTab stdin={stdin} onStdin={onStdin} />}
        {tab === "errors" && <ErrorsTab view={view} />}
        {tab === "environment" && <EnvironmentTab language={language} />}
      </div>
    </div>
  );
}
