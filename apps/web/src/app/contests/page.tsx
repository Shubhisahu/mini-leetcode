"use client";
import React, { useEffect, useState } from "react";
import Navbar from "@/components/Navbar";
import Link from "next/link";
import { apiFetch } from "@/lib/api";

interface Contest {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  style: string;
  startsAt: string;
  endsAt: string;
  isRated: boolean;
  status: "UPCOMING" | "ONGOING" | "ENDED";
  problemCount: number;
  participantCount: number;
}

function useCountdown(target: string) {
  const [diff, setDiff] = useState(() => new Date(target).getTime() - Date.now());
  useEffect(() => {
    const id = setInterval(() => setDiff(new Date(target).getTime() - Date.now()), 1000);
    return () => clearInterval(id);
  }, [target]);
  return diff;
}

function formatDuration(ms: number) {
  if (ms <= 0) return "00:00:00";
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1_000);
  return [h, m, s].map(n => String(n).padStart(2, "0")).join(":");
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString("en-IN", {
    dateStyle: "medium", timeStyle: "short",
  });
}

function statusBadge(status: Contest["status"]) {
  const map = {
    ONGOING:  { bg: "#10b981", label: "LIVE" },
    UPCOMING: { bg: "#3b82f6", label: "UPCOMING" },
    ENDED:    { bg: "#6b7280", label: "ENDED" },
  };
  const { bg, label } = map[status];
  return (
    <span style={{
      background: bg, color: "#fff", fontSize: "0.65rem", fontWeight: 700,
      letterSpacing: "0.08em", padding: "2px 8px", borderRadius: "999px",
      display: "inline-flex", alignItems: "center", gap: 4,
    }}>
      {status === "ONGOING" && (
        <span style={{
          width: 6, height: 6, borderRadius: "50%", background: "#fff",
          animation: "pulse 1.5s ease-in-out infinite",
        }} />
      )}
      {label}
    </span>
  );
}

function ContestCard({ c }: { c: Contest }) {
  const msToStart = useCountdown(c.startsAt);
  const msToEnd   = useCountdown(c.endsAt);

  const isOngoing  = c.status === "ONGOING";
  const isUpcoming = c.status === "UPCOMING";

  return (
    <Link href={`/contests/${c.slug}`} style={{ textDecoration: "none" }}>
      <div className="contest-card" style={{
        background: isOngoing
          ? "linear-gradient(135deg, rgba(16,185,129,0.12) 0%, rgba(30,41,59,0.9) 100%)"
          : "rgba(30,41,59,0.7)",
        border: isOngoing ? "1px solid rgba(16,185,129,0.4)" : "1px solid rgba(99,102,241,0.15)",
        borderRadius: 16, padding: "24px 28px", cursor: "pointer",
        transition: "all 0.25s ease",
        backdropFilter: "blur(10px)",
        boxShadow: isOngoing ? "0 0 32px rgba(16,185,129,0.15)" : "none",
      }}>
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
          <div>
            {statusBadge(c.status)}
            {c.isRated && (
              <span style={{
                marginLeft: 6, background: "rgba(251,191,36,0.15)", color: "#fbbf24",
                fontSize: "0.65rem", fontWeight: 700, letterSpacing: "0.06em",
                padding: "2px 7px", borderRadius: 999,
              }}>RATED</span>
            )}
          </div>
          <span style={{ fontSize: "0.75rem", color: "#64748b" }}>{c.style}</span>
        </div>

        <h3 style={{ margin: "8px 0 6px", fontSize: "1.1rem", fontWeight: 700, color: "#f1f5f9" }}>
          {c.title}
        </h3>
        {c.description && (
          <p style={{ margin: "0 0 16px", fontSize: "0.82rem", color: "#94a3b8", lineHeight: 1.5,
            overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
            {c.description}
          </p>
        )}

        {/* Timer */}
        {isOngoing && (
          <div style={{
            background: "rgba(16,185,129,0.1)", borderRadius: 10, padding: "10px 14px",
            marginBottom: 14, display: "flex", alignItems: "center", gap: 10,
          }}>
            <span style={{ fontSize: "0.75rem", color: "#10b981", fontWeight: 600 }}>Time Remaining</span>
            <span style={{ fontFamily: "'Courier New', monospace", fontSize: "1.1rem", fontWeight: 700,
              color: "#10b981", letterSpacing: "0.05em" }}>
              {formatDuration(msToEnd)}
            </span>
          </div>
        )}
        {isUpcoming && (
          <div style={{
            background: "rgba(59,130,246,0.08)", borderRadius: 10, padding: "10px 14px",
            marginBottom: 14, display: "flex", alignItems: "center", gap: 10,
          }}>
            <span style={{ fontSize: "0.75rem", color: "#3b82f6", fontWeight: 600 }}>Starts in</span>
            <span style={{ fontFamily: "'Courier New', monospace", fontSize: "1.1rem", fontWeight: 700,
              color: "#3b82f6", letterSpacing: "0.05em" }}>
              {formatDuration(msToStart)}
            </span>
          </div>
        )}
        {c.status === "ENDED" && (
          <p style={{ fontSize: "0.78rem", color: "#64748b", marginBottom: 14 }}>
            Ended {formatDate(c.endsAt)}
          </p>
        )}

        {/* Stats */}
        <div style={{ display: "flex", gap: 20, fontSize: "0.8rem", color: "#64748b" }}>
          <span>📋 {c.problemCount} problems</span>
          <span>👥 {c.participantCount} participants</span>
          <span>🕐 {formatDate(c.startsAt)}</span>
        </div>
      </div>
    </Link>
  );
}

export default function ContestsPage() {
  const [contests, setContests]   = useState<Contest[]>([]);
  const [loading, setLoading]     = useState(true);
  const [tab, setTab]             = useState<"ALL" | "ONGOING" | "UPCOMING" | "ENDED">("ALL");

  useEffect(() => {
    apiFetch("/api/contests")
      .then(r => r.json())
      .then(setContests)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const filtered = tab === "ALL" ? contests : contests.filter(c => c.status === tab);
  const ongoing  = contests.filter(c => c.status === "ONGOING");
  const upcoming = contests.filter(c => c.status === "UPCOMING");
  const ended    = contests.filter(c => c.status === "ENDED");

  const tabs: { key: typeof tab; label: string; count: number }[] = [
    { key: "ALL",      label: "All",      count: contests.length },
    { key: "ONGOING",  label: "Live",     count: ongoing.length },
    { key: "UPCOMING", label: "Upcoming", count: upcoming.length },
    { key: "ENDED",    label: "Past",     count: ended.length },
  ];

  return (
    <div className="page-container" style={{ minHeight: "100vh", overflowY: "auto" }}>
      <Navbar />
      <style>{`
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.4} }
        .contest-card:hover { transform: translateY(-3px); box-shadow: 0 8px 32px rgba(99,102,241,0.2) !important; }
        .tab-btn { background: none; border: none; cursor: pointer; padding: 8px 18px; border-radius: 8px;
          font-size: 0.85rem; font-weight: 600; color: #64748b; transition: all 0.2s; }
        .tab-btn.active { background: rgba(99,102,241,0.15); color: #6366f1; }
        .tab-btn:hover:not(.active) { color: #94a3b8; background: rgba(255,255,255,0.04); }
      `}</style>

      <main style={{ maxWidth: 1100, margin: "0 auto", padding: "40px 24px" }}>
        {/* Hero */}
        <div style={{ marginBottom: 36, textAlign: "center" }}>
          <h1 style={{ fontSize: "2.2rem", fontWeight: 800, margin: "0 0 10px",
            background: "linear-gradient(135deg, #6366f1, #a78bfa)", WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent" }}>
            Contests
          </h1>
          <p style={{ color: "#64748b", fontSize: "1rem", margin: 0 }}>
            Compete with others and improve your ranking in rated contests.
          </p>
        </div>

        {/* Live Contest Banner */}
        {ongoing.length > 0 && (
          <div style={{
            background: "linear-gradient(135deg, rgba(16,185,129,0.15), rgba(5,150,105,0.1))",
            border: "1px solid rgba(16,185,129,0.3)", borderRadius: 14, padding: "16px 24px",
            marginBottom: 28, display: "flex", alignItems: "center", justifyContent: "space-between",
            flexWrap: "wrap", gap: 12,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span style={{
                width: 10, height: 10, borderRadius: "50%", background: "#10b981",
                animation: "pulse 1.5s ease-in-out infinite", flexShrink: 0,
              }} />
              <div>
                <span style={{ fontWeight: 700, color: "#10b981", fontSize: "0.9rem" }}>
                  {ongoing.length} Contest{ongoing.length > 1 ? "s" : ""} Running Now
                </span>
                <p style={{ margin: 0, fontSize: "0.78rem", color: "#64748b" }}>
                  Join now and compete with other participants!
                </p>
              </div>
            </div>
            <Link href={`/contests/${ongoing[0].slug}`}>
              <button style={{
                background: "#10b981", color: "#fff", border: "none", borderRadius: 8,
                padding: "8px 20px", fontWeight: 700, fontSize: "0.85rem", cursor: "pointer",
              }}>Enter Contest →</button>
            </Link>
          </div>
        )}

        {/* Tab Bar */}
        <div style={{ display: "flex", gap: 4, marginBottom: 24, background: "rgba(15,23,42,0.5)",
          borderRadius: 10, padding: 4, width: "fit-content" }}>
          {tabs.map(t => (
            <button key={t.key} className={`tab-btn ${tab === t.key ? "active" : ""}`}
              onClick={() => setTab(t.key)}>
              {t.label}
              {t.count > 0 && (
                <span style={{
                  marginLeft: 6, background: tab === t.key ? "rgba(99,102,241,0.25)" : "rgba(255,255,255,0.07)",
                  color: tab === t.key ? "#6366f1" : "#475569",
                  fontSize: "0.72rem", padding: "1px 6px", borderRadius: 999,
                }}>{t.count}</span>
              )}
            </button>
          ))}
        </div>

        {/* Contest Grid */}
        {loading ? (
          <div style={{ textAlign: "center", padding: 60, color: "#64748b" }}>Loading contests…</div>
        ) : filtered.length === 0 ? (
          <div style={{ textAlign: "center", padding: 60, color: "#64748b" }}>No contests found.</div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", gap: 20 }}>
            {filtered.map(c => <ContestCard key={c.id} c={c} />)}
          </div>
        )}
      </main>
    </div>
  );
}
