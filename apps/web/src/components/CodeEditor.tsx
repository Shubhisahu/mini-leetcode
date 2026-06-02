"use client";

import React, { useRef, useState } from "react";
import Editor from "@monaco-editor/react";
import { io, Socket } from "socket.io-client";
import { apiFetch } from "@/lib/api";

interface CodeEditorProps {
  problemSlug: string;
  initialCode?: string;
  language?: string;
}

type Verdict =
  | "ACCEPTED"
  | "WRONG_ANSWER"
  | "TIME_LIMIT_EXCEEDED"
  | "MEMORY_LIMIT_EXCEEDED"
  | "RUNTIME_ERROR"
  | "COMPILATION_ERROR"
  | "SYSTEM_ERROR";

interface ExecutionResult {
  status: string;
  verdict: Verdict | null;
  passedTcCount: number;
  totalTcCount: number;
  peakTimeMs: number | null;
  peakMemoryBytes: string | null;
  compileOutput: string | null;
  stderrTruncated: string | null;
  stdoutTruncated: string | null;
}

const LANGUAGES = [
  { id: "python",     label: "Python 3",    monacoId: "python" },
  { id: "cpp",        label: "C++ 17",       monacoId: "cpp" },
  { id: "java",       label: "Java 21",      monacoId: "java" },
];

const VERDICT_CLASS: Record<string, string> = {
  ACCEPTED:             "verdict-ac",
  WRONG_ANSWER:         "verdict-wa",
  TIME_LIMIT_EXCEEDED:  "verdict-tle",
  MEMORY_LIMIT_EXCEEDED:"verdict-mle",
  COMPILATION_ERROR:    "verdict-ce",
  RUNTIME_ERROR:        "verdict-re",
  SYSTEM_ERROR:         "verdict-re",
};

const VERDICT_LABEL: Record<string, string> = {
  ACCEPTED:              "✓ Accepted",
  WRONG_ANSWER:          "✗ Wrong Answer",
  TIME_LIMIT_EXCEEDED:   "⏱ Time Limit Exceeded",
  MEMORY_LIMIT_EXCEEDED: "💾 Memory Limit Exceeded",
  COMPILATION_ERROR:     "⚡ Compilation Error",
  RUNTIME_ERROR:         "💥 Runtime Error",
  SYSTEM_ERROR:          "⚠ System Error",
};

const TERMINAL_STATUSES = new Set([
  "ACCEPTED", "WRONG_ANSWER", "TIME_LIMIT_EXCEEDED",
  "MEMORY_LIMIT_EXCEEDED", "RUNTIME_ERROR", "COMPILATION_ERROR", "SYSTEM_ERROR",
]);

const DEFAULT_CODE: Record<string, string> = {
  python: `class Solution:
    def solve(self):
        # Write your solution here
        pass
`,
  cpp: `#include <bits/stdc++.h>
using namespace std;

class Solution {
public:
    // Write your solution here
};
`,
  java: `class Solution {
    // Write your solution here
}
`,
};

export default function CodeEditor({
  problemSlug,
  initialCode = "",
  language: initLang = "python",
}: CodeEditorProps) {
  const [language, setLanguage] = useState(initLang);
  const [code, setCode] = useState(initialCode || DEFAULT_CODE[initLang] || "");
  const [codeByLang, setCodeByLang] = useState<Record<string, string>>({
    [initLang]: initialCode || DEFAULT_CODE[initLang] || "",
  });
  const [isRunning, setIsRunning]   = useState(false);
  const [runLabel, setRunLabel]     = useState<"run" | "submit">("submit");
  const [result, setResult]         = useState<ExecutionResult | null>(null);
  const [statusMsg, setStatusMsg]   = useState<string | null>(null);
  const [showResults, setShowResults] = useState(false);

  // Socket ref — cleaned up on unmount or next submission
  const socketRef = useRef<Socket | null>(null);

  React.useEffect(() => {
    return () => { socketRef.current?.disconnect(); };
  }, []);

  // Switch language
  const handleLanguageChange = (newLang: string) => {
    // Save current code
    setCodeByLang((prev) => ({ ...prev, [language]: code }));
    // Load saved code for new language, or default
    const saved = codeByLang[newLang];
    const next = saved !== undefined ? saved : (DEFAULT_CODE[newLang] || "");
    setLanguage(newLang);
    setCode(next);
  };

  const handleEditorChange = (val: string | undefined) => {
    const v = val ?? "";
    setCode(v);
    setCodeByLang((prev) => ({ ...prev, [language]: v }));
  };

  // ── WebSocket-based verdict listener ──────────────────────────────────────
  const listenForVerdict = (submissionId: string) => {
    // Disconnect any previous socket
    socketRef.current?.disconnect();

    const socket = io('http://localhost:8080', {
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    // Hard timeout — 60s in case socket never fires
    const timeoutId = setTimeout(() => {
      console.warn('[WS] Verdict timeout — falling back to polling');
      socket.disconnect();
      pollFallback(submissionId);
    }, 60_000);

    socket.on('connect', () => {
      console.log('[WS] Connected, subscribing to submission:', submissionId);
      socket.emit('subscribe', submissionId);
    });

    socket.on('submission:update', (update: Record<string, unknown>) => {
      if (update.type === 'status') {
        setStatusMsg(formatStatus(update.status as string));
      } else if (update.type === 'verdict') {
        clearTimeout(timeoutId);
        socket.disconnect();
        setResult(update as unknown as ExecutionResult);
        setIsRunning(false);
        setShowResults(true);
      }
    });

    socket.on('connect_error', (err) => {
      console.warn('[WS] Connection failed, falling back to polling:', err.message);
      clearTimeout(timeoutId);
      socket.disconnect();
      pollFallback(submissionId);
    });
  };

  // ── Polling fallback (used if WebSocket fails) ────────────────────────────
  const pollFallback = async (submissionId: string) => {
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      try {
        const res = await apiFetch(`/api/submissions/${submissionId}`);
        if (!res.ok) continue;
        const data: ExecutionResult = await res.json();
        setStatusMsg(formatStatus(data.status));
        if (TERMINAL_STATUSES.has(data.status)) {
          setResult(data);
          setIsRunning(false);
          setShowResults(true);
          return;
        }
      } catch { /* keep going */ }
    }
    setStatusMsg('Timed out waiting for result');
    setIsRunning(false);
  };

  const formatStatus = (s: string) => {
    switch (s) {
      case "CREATED":    return "Creating…";
      case "QUEUED":     return "Queued…";
      case "ASSIGNED":   return "Worker assigned…";
      case "COMPILING":  return "Compiling…";
      case "RUNNING":    return "Running test cases…";
      case "EVALUATING": return "Evaluating…";
      default:           return s;
    }
  };

  const submit = async (mode: "run" | "submit") => {
    setIsRunning(true);
    setRunLabel(mode);
    setResult(null);
    setShowResults(false);
    setStatusMsg(mode === "run" ? "Running…" : "Submitting…");

    try {
      const res = await apiFetch("/api/submissions", {
        method: "POST",
        body: JSON.stringify({ code, language, problemSlug }),
      });

      // Cookie missing / expired → redirect to login
      if (res.status === 401) {
        alert("Please sign in to submit code.");
        window.location.href = "/login";
        return;
      }

      const data = await res.json();

      if (!res.ok) {
        setStatusMsg(`Error: ${data.error}`);
        setIsRunning(false);
        setShowResults(true);
        return;
      }

      setStatusMsg("Queued…");
      listenForVerdict(data.submissionId);
    } catch {
      setStatusMsg("Failed to connect to server");
      setIsRunning(false);
      setShowResults(true);
    }
  };

  const verdictClass = result?.verdict ? VERDICT_CLASS[result.verdict] ?? "" : "";
  const verdictLabel = result?.verdict ? VERDICT_LABEL[result.verdict] ?? result.verdict : "";
  const errorOutput  = result?.compileOutput || result?.stderrTruncated || null;
  const langMeta = LANGUAGES.find((l) => l.id === language) ?? LANGUAGES[0];

  const memDisplay = result?.peakMemoryBytes
    ? `${(Number(result.peakMemoryBytes) / (1024 * 1024)).toFixed(1)} MB`
    : "—";

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      {/* ── Toolbar ── */}
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          {/* Language selector */}
          <select
            className="form-select"
            value={language}
            onChange={(e) => handleLanguageChange(e.target.value)}
            disabled={isRunning}
          >
            {LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>{l.label}</option>
            ))}
          </select>
        </div>

        <div className="editor-toolbar-right">
          {/* Status indicator */}
          {isRunning && (
            <span style={{
              display: "flex", alignItems: "center", gap: "6px",
              fontSize: "0.8rem", color: "var(--text-muted)"
            }}>
              <span className="spinner" />
              {statusMsg}
            </span>
          )}

          {/* Run button */}
          <button
            className="btn-run"
            onClick={() => submit("run")}
            disabled={isRunning}
            title="Run code against sample test cases"
          >
            ▷ Run
          </button>

          {/* Submit button */}
          <button
            className="btn-submit"
            onClick={() => submit("submit")}
            disabled={isRunning}
            title="Submit against all hidden test cases"
          >
            {isRunning && runLabel === "submit" ? (
              <><span className="spinner" style={{ width: 12, height: 12 }} /> Submitting…</>
            ) : (
              "Submit"
            )}
          </button>
        </div>
      </div>

      {/* ── Monaco Editor ── */}
      <div className="editor-area">
        <Editor
          height="100%"
          width="100%"
          theme="vs-dark"
          language={langMeta.monacoId}
          value={code}
          onChange={handleEditorChange}
          options={{
            minimap: { enabled: false },
            fontSize: 14,
            fontFamily: "'Fira Code', 'Cascadia Code', Consolas, monospace",
            fontLigatures: true,
            scrollBeyondLastLine: false,
            automaticLayout: true,
            padding: { top: 16, bottom: 16 },
            lineNumbersMinChars: 3,
            renderLineHighlight: "gutter",
            overviewRulerBorder: false,
            scrollbar: {
              verticalScrollbarSize: 6,
              horizontalScrollbarSize: 6,
            },
          }}
        />
      </div>

      {/* ── Results Panel ── */}
      <div className={`results-panel${showResults ? "" : " hidden"}`}>
        {showResults && (
          <>
            <div className="results-header">
              <div className="results-title">
                {result ? (
                  <span className={`verdict-text ${verdictClass}`}>{verdictLabel}</span>
                ) : (
                  <span style={{ color: "var(--text-muted)", fontSize: "0.82rem" }}>
                    {statusMsg}
                  </span>
                )}
              </div>
              <button className="close-btn" onClick={() => setShowResults(false)}>✕</button>
            </div>

            <div className="results-body fade-in">
              {result && (
                <>
                  {/* Stats row */}
                  <div className="stats-row">
                    <div className="stat-chip">
                      <span className="stat-chip-label">Runtime</span>
                      <span className="stat-chip-value">
                        {result.peakTimeMs !== null ? `${result.peakTimeMs} ms` : "—"}
                      </span>
                    </div>
                    <div className="stat-chip">
                      <span className="stat-chip-label">Memory</span>
                      <span className="stat-chip-value">{memDisplay}</span>
                    </div>
                    <div className="stat-chip">
                      <span className="stat-chip-label">Test Cases</span>
                      <span className="stat-chip-value">
                        {result.passedTcCount} / {result.totalTcCount}
                      </span>
                    </div>
                  </div>

                  {/* Error output */}
                  {errorOutput && (
                    <pre className="error-output">{errorOutput}</pre>
                  )}
                </>
              )}

              {/* Non-terminal status */}
              {!result && statusMsg && (
                <span style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
                  {statusMsg}
                </span>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
