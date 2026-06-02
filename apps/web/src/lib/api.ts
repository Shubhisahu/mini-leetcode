/**
 * apps/web/src/lib/api.ts
 *
 * Centralised fetch wrapper that:
 *  - Always sends credentials (httpOnly cookie) with every request
 *  - Sets Content-Type: application/json by default
 *  - Points at the API server
 *
 * Usage:
 *   import { apiFetch } from '@/lib/api';
 *   const res = await apiFetch('/api/auth/profile');
 */

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080';

export async function apiFetch(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  return fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',  // ← sends the httpOnly cookie automatically
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
}
