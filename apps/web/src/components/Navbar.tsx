"use client";
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { apiFetch } from '@/lib/api';

export default function Navbar() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [username, setUsername]     = useState('');
  const pathname = usePathname();

  useEffect(() => {
    // Check session via cookie — no localStorage token needed
    apiFetch('/api/auth/me')
      .then(async (res) => {
        if (res.ok) {
          const data = await res.json();
          setIsLoggedIn(true);
          setUsername(data.user?.username ?? localStorage.getItem('username') ?? '');
        } else {
          setIsLoggedIn(false);
          setUsername('');
        }
      })
      .catch(() => {
        // API unreachable — fallback: stay logged-out state
        setIsLoggedIn(false);
      });
  }, [pathname]); // Re-check on route change

  const handleLogout = async () => {
    // Tell the API to clear the httpOnly cookie
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    localStorage.removeItem('username');
    setIsLoggedIn(false);
    window.location.href = '/';
  };

  return (
    <nav className="navbar">
      <div className="nav-brand">
        <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'inherit' }}>
          <span className="logo-icon" />
          LeetClone
        </Link>
      </div>

      <div className="nav-links">
        <Link href="/" className={pathname === '/' ? 'active' : ''}>Problems</Link>
        <Link href="/contests" className={pathname.startsWith('/contests') ? 'active' : ''}>Contests</Link>
        <Link href="#" className="">Discuss</Link>
      </div>

      <div className="nav-actions">
        {isLoggedIn ? (
          <>
            <Link href="/profile">
              <button className="btn-secondary" style={{ gap: '6px' }}>
                <span style={{
                  width: 22, height: 22, borderRadius: '50%',
                  background: 'linear-gradient(135deg, #10b981, #34d399)',
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '0.7rem', fontWeight: 700, color: '#fff', flexShrink: 0
                }}>
                  {username ? username[0].toUpperCase() : 'U'}
                </span>
                {username || 'Profile'}
              </button>
            </Link>
            <button className="btn-secondary" onClick={handleLogout}>Sign Out</button>
          </>
        ) : (
          <>
            <Link href="/login">
              <button className="btn-secondary">Sign In</button>
            </Link>
            <Link href="/register">
              <button className="btn-primary">Sign Up</button>
            </Link>
          </>
        )}
      </div>
    </nav>
  );
}
