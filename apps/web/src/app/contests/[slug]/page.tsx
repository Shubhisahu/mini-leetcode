"use client";
import React, { useEffect, useRef, useState } from "react";
import { use } from "react";
import Navbar from "@/components/Navbar";
import Link from "next/link";
import { apiFetch } from "@/lib/api";

// ─── Types ────────────────────────────────────────────────────────────────────
interface Problem { id: string; slug: string; title: string; difficulty: string; }
interface ContestProblem { label: string; orderIndex: number; scoreValue: number; problem: Problem; }
interface Participant { id: string; user: { id: string; username: string }; totalScore: number; penaltyMinutes: number; currentRank: number | null; }
interface ContestDetail {
  id: string; slug: string; title: string; description: string | null;
  style: string; startsAt: string; endsAt: string;
  isRated: boolean; isPublic: boolean;
  status: "UPCOMING" | "ONGOING" | "ENDED";
  problems: ContestProblem[];
  participants: Participant[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatDuration(ms: number) {
  if (ms <= 0) return "00:00:00";
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1_000);
  return [h, m, s].map(n => String(n).padStart(2, "0")).join(":");
}

function difficultyColor(d: string) {
  return d === "EASY" ? "#10b981" : d === "MEDIUM" ? "#f59e0b" : "#ef4444";
}

const LABEL_COLORS = ["#6366f1","#10b981","#f59e0b","#ef4444","#a78bfa","#06b6d4"];

// ─── Sub-components ───────────────────────────────────────────────────────────
function Timer({ contest }: { contest: ContestDetail }) {
  const [ms, setMs] = useState(0);
  useEffect(() => {
    const target = contest.status === "UPCOMING" ? contest.startsAt : contest.endsAt;
    const tick = () => setMs(new Date(target).getTime() - Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [contest]);

  const label = contest.status === "UPCOMING" ? "Starts in" : contest.status === "ONGOING" ? "Time left" : "Ended";
  const color = contest.status === "ONGOING" ? "#10b981" : contest.status === "UPCOMING" ? "#3b82f6" : "#64748b";

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
      <span style={{ fontSize: "0.82rem", color, fontWeight: 600 }}>{label}</span>
      {contest.status !== "ENDED" && (
        <div style={{ display: "flex", gap: 6 }}>
          {formatDuration(ms).split(":").map((seg, i) => (
            <React.Fragment key={i}>
              <div style={{
                background: "rgba(15,23,42,0.7)", borderRadius: 8, padding: "6px 12px",
                fontFamily: "'Courier New', monospace", fontSize: "1.5rem", fontWeight: 700,
                color, minWidth: 52, textAlign: "center", border: `1px solid ${color}33`,
              }}>{seg}</div>
              {i < 2 && <span style={{ color, fontSize: "1.5rem", fontWeight: 700, alignSelf: "center" }}>:</span>}
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
}

function ProblemRow({ cp, idx }: { cp: ContestProblem; idx: number }) {
  const labelColor = LABEL_COLORS[idx % LABEL_COLORS.length];
  return (
    <Link href={`/problems/${cp.problem.slug}`} style={{ textDecoration: "none" }}>
      <div className="problem-row-contest" style={{
        display: "flex", alignItems: "center", gap: 16,
        padding: "16px 20px", borderRadius: 12, marginBottom: 8,
        background: "rgba(30,41,59,0.6)", border: "1px solid rgba(99,102,241,0.1)",
        cursor: "pointer", transition: "all 0.2s",
      }}>
        {/* Label badge */}
        <div style={{
          width: 36, height: 36, borderRadius: 10, flexShrink: 0,
          background: `${labelColor}22`, border: `1.5px solid ${labelColor}55`,
          display: "flex", alignItems: "center", justifyContent: "center",
          fontWeight: 800, fontSize: "0.95rem", color: labelColor,
        }}>{cp.label}</div>

        {/* Title + difficulty */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ margin: 0, fontWeight: 600, color: "#f1f5f9", fontSize: "0.95rem",
            whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {cp.problem.title}
          </p>
          <span style={{ fontSize: "0.75rem", color: difficultyColor(cp.problem.difficulty), fontWeight: 600 }}>
            {cp.problem.difficulty}
          </span>
        </div>

        {/* Points */}
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <p style={{ margin: 0, fontWeight: 700, color: labelColor, fontSize: "0.9rem" }}>{cp.scoreValue}</p>
          <p style={{ margin: 0, fontSize: "0.7rem", color: "#64748b" }}>points</p>
        </div>
      </div>
    </Link>
  );
}

function Leaderboard({ participants, problems }: { participants: Participant[]; problems: ContestProblem[] }) {
  return (
    <div style={{ background: "rgba(15,23,42,0.6)", borderRadius: 16, padding: 0, overflow: "hidden",
      border: "1px solid rgba(99,102,241,0.15)" }}>
      {/* Header */}
      <div style={{
        background: "rgba(99,102,241,0.08)", padding: "12px 20px",
        display: "grid", gridTemplateColumns: "40px 1fr 80px 80px",
        gap: 8, borderBottom: "1px solid rgba(99,102,241,0.1)",
        fontSize: "0.72rem", fontWeight: 700, color: "#64748b", letterSpacing: "0.06em",
      }}>
        <span>#</span><span>PARTICIPANT</span><span style={{ textAlign: "center" }}>SOLVED</span><span style={{ textAlign: "right" }}>PENALTY</span>
      </div>

      {participants.length === 0 ? (
        <div style={{ padding: "32px 20px", textAlign: "center", color: "#64748b", fontSize: "0.85rem" }}>
          No participants yet. Be the first to register!
        </div>
      ) : (
        participants.map((p, i) => {
          const rank = p.currentRank ?? i + 1;
          const medal = rank === 1 ? "🥇" : rank === 2 ? "🥈" : rank === 3 ? "🥉" : null;
          return (
            <div key={p.id} style={{
              display: "grid", gridTemplateColumns: "40px 1fr 80px 80px",
              gap: 8, padding: "12px 20px", alignItems: "center",
              borderBottom: "1px solid rgba(99,102,241,0.05)",
              background: i === 0 ? "rgba(99,102,241,0.06)" : "transparent",
              transition: "background 0.15s",
            }}>
              <span style={{ fontSize: "0.85rem", fontWeight: 700,
                color: rank <= 3 ? "#fbbf24" : "#64748b" }}>
                {medal || rank}
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{
                  width: 28, height: 28, borderRadius: "50%", flexShrink: 0,
                  background: "linear-gradient(135deg, #6366f1, #a78bfa)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: "0.75rem", fontWeight: 700, color: "#fff",
                }}>
                  {p.user.username[0].toUpperCase()}
                </div>
                <span style={{ fontWeight: 600, color: "#e2e8f0", fontSize: "0.88rem",
                  whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {p.user.username}
                </span>
              </div>
              <div style={{ textAlign: "center" }}>
                <span style={{ fontWeight: 700, color: "#10b981", fontSize: "0.95rem" }}>{p.totalScore}</span>
                <span style={{ color: "#475569", fontSize: "0.75rem" }}>/{problems.length}</span>
              </div>
              <div style={{ textAlign: "right" }}>
                <span style={{ color: "#f59e0b", fontWeight: 600, fontSize: "0.85rem" }}>
                  {p.penaltyMinutes}m
                </span>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function ContestPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const [contest, setContest]       = useState<ContestDetail | null>(null);
  const [loading, setLoading]       = useState(true);
  const [registered, setRegistered] = useState(false);
  const [regLoading, setRegLoading] = useState(false);
  const [activeTab, setActiveTab]   = useState<"problems" | "leaderboard">("problems");
  const refreshRef = useRef<NodeJS.Timeout | null>(null);

  const fetchContest = () => {
    apiFetch(`/api/contests/${slug}`)
      .then(r => r.json())
      .then((data: ContestDetail) => { setContest(data); setLoading(false); })
      .catch(() => setLoading(false));
  };

  const fetchMyStatus = () => {
    apiFetch(`/api/contests/${slug}/my-status`)
      .then(r => r.ok ? r.json() : null)
      .then(d => d && setRegistered(d.registered))
      .catch(() => {});
  };

  useEffect(() => {
    fetchContest();
    fetchMyStatus();
    // Refresh leaderboard every 30s during live contest
    refreshRef.current = setInterval(fetchContest, 30_000);
    return () => { if (refreshRef.current) clearInterval(refreshRef.current); };
  }, [slug]);

  const handleRegister = async () => {
    setRegLoading(true);
    try {
      const res = await apiFetch(`/api/contests/${slug}/register`, { method: "POST" });
      if (res.ok) { setRegistered(true); fetchContest(); }
      else {
        const d = await res.json();
        alert(d.error || "Failed to register");
      }
    } finally { setRegLoading(false); }
  };

  if (loading) return (
    <div className="page-container" style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <Navbar />
      <span style={{ color: "#64748b", marginTop: 80 }}>Loading contest…</span>
    </div>
  );

  if (!contest) return (
    <div className="page-container" style={{ minHeight: "100vh" }}>
      <Navbar />
      <div style={{ textAlign: "center", padding: 80, color: "#64748b" }}>Contest not found.</div>
    </div>
  );

  const canRegister = contest.status !== "ENDED" && !registered;
  const statusColor = contest.status === "ONGOING" ? "#10b981" : contest.status === "UPCOMING" ? "#3b82f6" : "#6b7280";

  return (
    <div className="page-container" style={{ minHeight: "100vh", overflowY: "auto" }}>
      <Navbar />
      <style>{`
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.4} }
        .problem-row-contest:hover { background: rgba(99,102,241,0.1) !important; transform: translateX(4px); }
        .tab-pill { background: none; border: none; cursor: pointer; padding: 7px 18px; border-radius: 8px;
          font-size: 0.85rem; font-weight: 600; color: #64748b; transition: all 0.2s; }
        .tab-pill.active { background: rgba(99,102,241,0.15); color: #6366f1; }
        .register-btn { padding: 10px 24px; border-radius: 10px; font-weight: 700; font-size: 0.9rem;
          cursor: pointer; border: none; transition: all 0.2s; }
        .register-btn:hover { filter: brightness(1.1); transform: translateY(-1px); }
      `}</style>

      {/* Contest Header */}
      <div style={{
        background: `linear-gradient(135deg, ${statusColor}18 0%, rgba(15,23,42,0.95) 100%)`,
        borderBottom: `1px solid ${statusColor}30`, padding: "32px 24px 24px",
      }}>
        <div style={{ maxWidth: 1100, margin: "0 auto" }}>
          {/* Status + badges */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
            {contest.status === "ONGOING" && (
              <span style={{ display: "flex", alignItems: "center", gap: 6,
                background: "rgba(16,185,129,0.15)", border: "1px solid rgba(16,185,129,0.3)",
                color: "#10b981", fontSize: "0.75rem", fontWeight: 700, padding: "4px 10px", borderRadius: 999 }}>
                <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#10b981",
                  animation: "pulse 1.5s ease-in-out infinite" }} />
                LIVE NOW
              </span>
            )}
            {contest.status === "UPCOMING" && (
              <span style={{ background: "rgba(59,130,246,0.15)", border: "1px solid rgba(59,130,246,0.3)",
                color: "#3b82f6", fontSize: "0.75rem", fontWeight: 700, padding: "4px 10px", borderRadius: 999 }}>
                UPCOMING
              </span>
            )}
            {contest.status === "ENDED" && (
              <span style={{ background: "rgba(107,114,128,0.2)", color: "#9ca3af",
                fontSize: "0.75rem", fontWeight: 700, padding: "4px 10px", borderRadius: 999 }}>
                ENDED
              </span>
            )}
            {contest.isRated && (
              <span style={{ background: "rgba(251,191,36,0.15)", color: "#fbbf24",
                fontSize: "0.72rem", fontWeight: 700, padding: "3px 9px", borderRadius: 999 }}>
                ⭐ RATED
              </span>
            )}
          </div>

          {/* Title + description */}
          <h1 style={{ fontSize: "1.9rem", fontWeight: 800, color: "#f1f5f9", margin: "0 0 6px" }}>
            {contest.title}
          </h1>
          {contest.description && (
            <p style={{ color: "#94a3b8", margin: "0 0 20px", fontSize: "0.9rem" }}>{contest.description}</p>
          )}

          {/* Timer + Register row */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
            <Timer contest={contest} />
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span style={{ fontSize: "0.8rem", color: "#64748b" }}>
                👥 {contest.participants.length} registered
              </span>
              <span style={{ fontSize: "0.8rem", color: "#64748b" }}>
                📋 {contest.problems.length} problems
              </span>
              {canRegister ? (
                <button className="register-btn" onClick={handleRegister} disabled={regLoading}
                  style={{ background: "linear-gradient(135deg, #6366f1, #8b5cf6)", color: "#fff" }}>
                  {regLoading ? "Registering…" : "Register"}
                </button>
              ) : registered ? (
                <span style={{ background: "rgba(16,185,129,0.15)", border: "1px solid rgba(16,185,129,0.3)",
                  color: "#10b981", padding: "8px 16px", borderRadius: 10, fontSize: "0.85rem", fontWeight: 600 }}>
                  ✓ Registered
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {/* Content */}
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "28px 24px" }}>
        {/* Mobile tab switch */}
        <div style={{ display: "flex", gap: 4, marginBottom: 20, background: "rgba(15,23,42,0.5)",
          borderRadius: 10, padding: 4, width: "fit-content" }}>
          {(["problems", "leaderboard"] as const).map(t => (
            <button key={t} className={`tab-pill ${activeTab === t ? "active" : ""}`} onClick={() => setActiveTab(t)}>
              {t === "problems" ? `📋 Problems (${contest.problems.length})` : `🏆 Leaderboard (${contest.participants.length})`}
            </button>
          ))}
        </div>

        {/* Two-column layout on desktop */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 380px", gap: 24, alignItems: "start" }}>
          {/* Problems column */}
          <div style={{ display: activeTab === "problems" || true ? "block" : "none" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
              <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "#94a3b8", letterSpacing: "0.06em" }}>
                PROBLEMS
              </h2>
              {contest.status === "ONGOING" && registered && (
                <span style={{ fontSize: "0.75rem", color: "#10b981" }}>Click a problem to start solving →</span>
              )}
            </div>
            {contest.problems.length === 0 ? (
              <div style={{ padding: "32px 20px", textAlign: "center", color: "#64748b", background: "rgba(30,41,59,0.4)",
                borderRadius: 12, border: "1px dashed rgba(99,102,241,0.2)" }}>
                Problems will be revealed when the contest starts.
              </div>
            ) : (
              contest.problems.map((cp, i) => <ProblemRow key={cp.problem.id} cp={cp} idx={i} />)
            )}
          </div>

          {/* Leaderboard column */}
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
              <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "#94a3b8", letterSpacing: "0.06em" }}>
                LEADERBOARD
              </h2>
              {contest.status === "ONGOING" && (
                <span style={{ fontSize: "0.7rem", color: "#475569" }}>Refreshes every 30s</span>
              )}
            </div>
            <Leaderboard participants={contest.participants} problems={contest.problems} />
          </div>
        </div>
      </div>
    </div>
  );
}
