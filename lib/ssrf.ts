import dns from 'node:dns/promises';
import net from 'node:net';

export const MAX_SSRF_REDIRECTS = 3;
export const MAX_UPSTREAM_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB

export type DnsLookupFn = (
  hostname: string
) => Promise<Array<{ address: string; family: number }>>;

export function isPrivateOrReservedIp(rawIp: string): boolean {
  let ip = rawIp.trim().toLowerCase();
  if (!ip) return true;

  // Strip IPv6 zone index if present
  const zoneIdx = ip.indexOf('%');
  if (zoneIdx !== -1) ip = ip.slice(0, zoneIdx);

  // Unwrap IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1)
  if (ip.startsWith('::ffff:')) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) ip = mapped;
  }

  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a >= 224) return true; // Multicast / reserved
    return false;
  }

  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true; // Unspecified / loopback
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // fc00::/7 unique local
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true; // fe80::/10 link-local
    }
    if (ip.startsWith('ff')) return true; // Multicast
    return false;
  }

  return true;
}

export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === '169.254.169.254'
  ) {
    return true;
  }
  if (net.isIP(host)) {
    return isPrivateOrReservedIp(host);
  }
  return false;
}

const defaultDnsLookup: DnsLookupFn = async (hostname: string) => {
  const records = await dns.lookup(hostname, { all: true });
  return records.map((r) => ({ address: r.address, family: r.family }));
};

/**
 * Validates URL scheme/hostname AND resolves DNS to block private/reserved IPs (prevents DNS rebinding).
 */
export async function validateAndResolveUpstreamUrl(
  rawUrl: string,
  dnsLookup: DnsLookupFn = defaultDnsLookup
): Promise<{ valid: boolean; error?: string; url?: URL }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, error: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, error: 'Only http:// or https:// URLs are allowed.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (isBlockedHostname(host)) {
    return { valid: false, error: 'Private, local, or metadata hostnames are blocked for SSRF protection.' };
  }

  if (!net.isIP(host)) {
    let resolved: Array<{ address: string; family: number }>;
    try {
      resolved = await dnsLookup(host);
    } catch {
      return { valid: false, error: `DNS resolution failed for upstream host '${host}'.` };
    }
    if (!resolved || resolved.length === 0) {
      return { valid: false, error: `No DNS records found for upstream host '${host}'.` };
    }
    for (const rec of resolved) {
      if (isPrivateOrReservedIp(rec.address)) {
        return {
          valid: false,
          error: `Upstream host '${host}' resolves to blocked private/reserved IP (${rec.address}).`,
        };
      }
    }
  }

  return { valid: true, url: parsed };
}

export interface SafeFetchOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  maxRedirects?: number;
  maxBytes?: number;
  dnsLookup?: DnsLookupFn;
  fetchImpl?: typeof fetch;
}

/**
 * Performs an SSRF-hardened upstream fetch:
 * - DNS-validates initial URL and every redirect hop (`redirect: 'manual'`)
 * - Enforces max redirects (default 3), timeout, and max response body size (default 2 MB)
 */
export async function safeUpstreamFetch(
  initialUrl: string,
  options: SafeFetchOptions = {}
): Promise<{ ok: boolean; status: number; text: string; finalUrl: string }> {
  const maxRedirects = options.maxRedirects ?? MAX_SSRF_REDIRECTS;
  const maxBytes = options.maxBytes ?? MAX_UPSTREAM_RESPONSE_BYTES;
  const timeoutMs = options.timeoutMs ?? 8000;
  const fetchFn = options.fetchImpl ?? fetch;

  let currentUrl = initialUrl;
  let method = (options.method || 'GET').toUpperCase();
  let body = options.body;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const check = await validateAndResolveUpstreamUrl(currentUrl, options.dnsLookup);
    if (!check.valid || !check.url) {
      throw new Error(check.error || 'Blocked by SSRF policy.');
    }

    const res = await fetchFn(check.url.toString(), {
      method,
      headers: options.headers,
      body: method === 'GET' || method === 'HEAD' ? undefined : body,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        throw new Error(`Upstream returned redirect (${res.status}) without Location header.`);
      }
      if (hop === maxRedirects) {
        throw new Error(`Upstream exceeded max redirects (${maxRedirects}).`);
      }
      currentUrl = new URL(location, check.url).toString();
      if (res.status === 301 || res.status === 302 || res.status === 303) {
        method = 'GET';
        body = undefined;
      }
      continue;
    }

    const contentLengthHeader = res.headers.get('content-length');
    if (contentLengthHeader && Number(contentLengthHeader) > maxBytes) {
      throw new Error(`Upstream response exceeded max size (${maxBytes} bytes).`);
    }

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > maxBytes) {
      throw new Error(`Upstream response exceeded max size (${maxBytes} bytes).`);
    }

    return {
      ok: res.ok,
      status: res.status,
      text: buf.toString('utf8'),
      finalUrl: check.url.toString(),
    };
  }

  throw new Error('Upstream redirect loop.');
}
