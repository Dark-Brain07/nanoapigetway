import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/adminAuth';
import { validateHealthCheckSameOrigin } from '@/lib/providerAuth';
import {
  decryptListingSecretForCall,
  getMarketplaceListingById,
  toPublicListing,
  updateMarketplaceListing,
} from '@/lib/marketplaceDb';
import { safeUpstreamFetch } from '@/lib/ssrf';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  const listing = await getMarketplaceListingById(context.params.id);
  if (!listing) {
    return NextResponse.json({ error: 'Listing not found.' }, { status: 404 });
  }

  // Health check MUST pass before approval can succeed
  const headers: Record<string, string> = {};
  if (listing.encryptedSecret || listing.secretLast4) {
    try {
      const secretVal = await decryptListingSecretForCall(listing);
      if (secretVal) {
        const hName = listing.secretHeaderName || 'Authorization';
        headers[hName] =
          hName.toLowerCase() === 'authorization' && !secretVal.startsWith('Bearer ')
            ? `Bearer ${secretVal}`
            : secretVal;
      }
    } catch {
      return NextResponse.json(
        { error: 'Unable to decrypt listing secret for pre-approval health check.' },
        { status: 503 }
      );
    }
  }

  const checkUrl = listing.healthCheckUrl || listing.upstreamUrl;
  const originCheck = validateHealthCheckSameOrigin(listing.upstreamUrl, checkUrl);
  if (!originCheck.valid) {
    return NextResponse.json(
      { error: `Approval blocked: ${originCheck.error}` },
      { status: 400 }
    );
  }
  const start = Date.now();
  try {
    const probe = await safeUpstreamFetch(checkUrl, {
      method: listing.method === 'POST' && !listing.healthCheckUrl ? 'POST' : 'GET',
      headers,
      body: listing.method === 'POST' && !listing.healthCheckUrl ? JSON.stringify({}) : undefined,
      timeoutMs: listing.timeoutMs,
    });
    if (!probe.ok) {
      return NextResponse.json(
        { error: `Approval blocked: upstream health check returned HTTP ${probe.status}.` },
        { status: 400 }
      );
    }
  } catch (err: any) {
    return NextResponse.json(
      { error: `Approval blocked: ${err?.message || 'Upstream health check failed'}` },
      { status: 400 }
    );
  }
  const latencyMs = Date.now() - start;

  const updated = await updateMarketplaceListing(listing.id, (l) => {
    l.status = 'live';
    l.lastHealthLatencyMs = latencyMs;
  });

  return NextResponse.json({
    success: true,
    healthLatencyMs: latencyMs,
    listing: updated ? toPublicListing(updated) : null,
  });
}
