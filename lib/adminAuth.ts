import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';

/**
 * Verifies admin API secret using constant-time comparison.
 * Fails closed with HTTP 503 if ADMIN_API_SECRET is not configured.
 * Never logs or echoes the secret.
 */
export function verifyAdminRequest(req: NextRequest): { ok: true } | { ok: false; response: NextResponse } {
  const configured = (process.env.ADMIN_API_SECRET || '').trim();
  if (!configured) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Admin approval endpoint is not configured on this server.', code: 'ADMIN_UNCONFIGURED' },
        { status: 503 }
      ),
    };
  }

  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const supplied = (req.headers.get('x-admin-secret') || bearer || '').trim();

  if (!supplied) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Missing admin authorization secret.', code: 'ADMIN_UNAUTHORIZED' },
        { status: 401 }
      ),
    };
  }

  const expectedBuf = Buffer.from(configured, 'utf8');
  const suppliedBuf = Buffer.from(supplied, 'utf8');

  if (expectedBuf.length !== suppliedBuf.length || !crypto.timingSafeEqual(expectedBuf, suppliedBuf)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Invalid admin authorization secret.', code: 'ADMIN_UNAUTHORIZED' },
        { status: 401 }
      ),
    };
  }

  return { ok: true };
}
