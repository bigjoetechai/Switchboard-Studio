/**
 * Normalizes user-entered web addresses for the Switchboard Web Browser input.
 * Accepts bare domains like "bbc.com" or "example.org/page" and upgrades them to https://.
 * Blocks unsafe schemes (javascript:, data:, file:, vbscript:, etc.).
 */
export function normalizeBrowserUrl(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  let trimmed = raw.trim();
  if (!trimmed || trimmed === 'https://' || trimmed === 'http://') return null;

  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    // Reject non-http(s) explicit schemes such as javascript: or data:
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^localhost(?::\d+)?(?:\/|$)/i.test(trimmed)) {
      return null;
    }
    trimmed = `https://${trimmed}`;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname || parsed.hostname.length > 253) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

export function buildBrowserProxyUrl(targetUrl: string): string {
  return `/api/browser/proxy?url=${encodeURIComponent(targetUrl)}`;
}
