"use client";
import React, { useEffect, useState } from 'react';
import Navbar from '@/components/Navbar';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';

interface UserProfile {
  id: string;
  username: string;
  email: string;
  xp: number;
  rating: number;
  problemsSolved: number;
  createdAt: string;
}

export default function ProfilePage() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading]   = useState(true);

  useEffect(() => {
    apiFetch('/api/auth/profile')
      .then((r) => {
        if (!r.ok) {
          window.location.href = '/login';
          return null;
        }
        return r.json();
      })
      .then((data) => { if (data) setProfile(data); })
      .catch(() => { window.location.href = '/login'; })
      .finally(() => setLoading(false));
  }, []);

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    localStorage.removeItem('username');
    window.location.href = '/';
  };


  if (loading) {
    return (
      <div className="page-container" style={{ height: '100vh', overflow: 'auto' }}>
        <Navbar />
        <div className="loading-state">
          <span className="spinner" style={{ width: 20, height: 20 }} />
          Loading profile…
        </div>
      </div>
    );
  }

  if (!profile) return null;

  const initials = profile.username.slice(0, 2).toUpperCase();
  const joinDate  = new Date(profile.createdAt).toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric',
  });

  return (
    <div className="page-container" style={{ height: '100vh', overflow: 'auto' }}>
      <Navbar />

      <main className="profile-page">
        {/* Header */}
        <div className="profile-header-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
            <div className="profile-avatar">{initials}</div>
            <div className="profile-info">
              <h1>{profile.username}</h1>
              <p>{profile.email}</p>
              <p style={{ marginTop: '0.2rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Member since {joinDate}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <Link href="/">
              <button className="btn-secondary">← Problems</button>
            </Link>
            <button className="btn-secondary" onClick={handleLogout}>
              Sign Out
            </button>
          </div>
        </div>

        {/* Stats */}
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-label">Contest Rating</div>
            <div className="stat-value">{profile.rating}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Total XP</div>
            <div className="stat-value">{profile.xp}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Problems Solved</div>
            <div className="stat-value">{profile.problemsSolved}</div>
          </div>
        </div>

        {/* CTA */}
        {profile.problemsSolved === 0 && (
          <div style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-lg)',
            padding: '2rem',
            textAlign: 'center',
          }}>
            <p style={{ color: 'var(--text-muted)', marginBottom: '1rem' }}>
              You haven&apos;t solved any problems yet. Start now!
            </p>
            <Link href="/">
              <button className="btn-primary">Browse Problems</button>
            </Link>
          </div>
        )}
      </main>
    </div>
  );
}
