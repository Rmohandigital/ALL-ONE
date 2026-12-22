/**
 * Safely resolves an optional VITE_API_BASE_URL against the current browser origin.
 * - Returns '' (same-origin relative /api/*) whenever the configured base is blank,
 *   malformed, points to localhost/127.0.0.1 from a remote page, or uses HTTP from HTTPS.
 * - Preserves split-origin local dev (e.g. http://127.0.0.1:5500 -> http://127.0.0.1:3000).
 */
function isLocalHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
}

export function resolveApiBase(envBase: string | undefined, pageOrigin: string | undefined): string {
  const cleaned = (envBase || '').trim().replace(/\/+$/, '');
  if (!cleaned) return '';

  try {
    const target = new URL(cleaned);
    if (!pageOrigin) {
      return isLocalHostname(target.hostname) ? '' : cleaned;
    }
    const page = new URL(pageOrigin);
    if (isLocalHostname(target.hostname) && !isLocalHostname(page.hostname)) {
      return '';
    }
    if (page.protocol === 'https:' && target.protocol === 'http:') {
      return '';
    }
    // If target already matches current origin, prefer relative paths for simplicity
    if (target.origin === page.origin) {
      return '';
    }
    return cleaned;
  } catch {
    return '';
  }
}

export function buildApiUrl(route: string, envBase: string | undefined, pageOrigin: string | undefined): string {
  const safeRoute = route.startsWith('/') ? route : `/${route}`;
  const base = resolveApiBase(envBase, pageOrigin);
  return `${base}${safeRoute}`;
}
