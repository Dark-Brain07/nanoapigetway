import { NextRequest, NextResponse } from 'next/server';
import {
  createMarketplaceListing,
  deleteMarketplaceListing,
  getMarketplaceListings,
  toPublicListing,
  updateMarketplaceListing,
} from '@/lib/marketplaceDb';
import {
  DEFAULT_LISTING_TIMEOUT_MS,
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_REQUIRE_APPROVAL,
  MAX_LISTING_PRICE_USDC,
  MAX_LISTING_TIMEOUT_MS,
  MIN_LISTING_PRICE_USDC,
  MarketplaceCategory,
  usdcToAtomic,
} from '@/lib/marketplaceConfig';
import { safeUpstreamFetch, validateAndResolveUpstreamUrl } from '@/lib/ssrf';
import { encryptSecretString as encryptSecret, maskSecretLast4 } from '@/lib/secretCrypto';
import { validateHealthCheckSameOrigin, verifyProviderListingsAuth } from '@/lib/providerAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const category = searchParams.get('category') || undefined;
  const search = searchParams.get('search') || undefined;
  const maxPriceRaw = searchParams.get('maxPrice');
  const providerWallet = searchParams.get('providerWallet') || undefined;
  const statusParam = searchParams.get('status') as any;

  let effectiveStatus: any = 'live';
  if (providerWallet) {
    const hasSig = Boolean(req.headers.get('x-provider-signature'));
    if (hasSig) {
      const auth = await verifyProviderListingsAuth(req.headers, providerWallet);
      if (!auth.valid) {
        return NextResponse.json({ error: auth.error || 'Unauthorized provider access.' }, { status: 401 });
      }
      effectiveStatus = statusParam || undefined;
    } else {
      // Unauthenticated providerWallet queries must never expose pending_approval or paused listings
      effectiveStatus = 'live';
    }
  }

  const listings = await getMarketplaceListings({
    status: effectiveStatus,
    category,
    search,
    maxPrice: maxPriceRaw ? parseFloat(maxPriceRaw) : undefined,
    providerWallet,
  });

  return NextResponse.json({
    listings: listings.map(toPublicListing),
    count: listings.length,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      providerWallet,
      name,
      description,
      category,
      tags,
      upstreamUrl,
      healthCheckUrl,
      method = 'GET',
      pathSlug,
      paramsDescription,
      exampleRequest,
      exampleResponse,
      priceUsdc,
      rateLimitPerMin = 60,
      timeoutMs = DEFAULT_LISTING_TIMEOUT_MS,
      maxTokens = null,
      upstreamSecret,
      secretHeaderName = 'Authorization',
      ownsRightToResell,
    } = body;

    if (!providerWallet || !/^0x[0-9a-fA-F]{40}$/.test(providerWallet)) {
      return NextResponse.json({ error: 'Valid 0x Arc Mainnet providerWallet is required.' }, { status: 400 });
    }
    if (!ownsRightToResell) {
      return NextResponse.json(
        { error: 'You must confirm you own or have the right to resell this API.' },
        { status: 400 }
      );
    }
    if (!name || !description || !upstreamUrl || !pathSlug) {
      return NextResponse.json(
        { error: 'name, description, upstreamUrl, and pathSlug are required.' },
        { status: 400 }
      );
    }

    const cleanSlug = String(pathSlug).trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (!cleanSlug || cleanSlug.length < 2) {
      return NextResponse.json({ error: 'pathSlug must contain at least 2 alphanumeric/hyphen characters.' }, { status: 400 });
    }

    const parsedPrice = Number(priceUsdc);
    if (isNaN(parsedPrice) || parsedPrice < MIN_LISTING_PRICE_USDC || parsedPrice > MAX_LISTING_PRICE_USDC) {
      return NextResponse.json(
        { error: `priceUsdc must be between $${MIN_LISTING_PRICE_USDC} and $${MAX_LISTING_PRICE_USDC}.` },
        { status: 400 }
      );
    }

    const urlCheck = await validateAndResolveUpstreamUrl(upstreamUrl);
    if (!urlCheck.valid) {
      return NextResponse.json({ error: urlCheck.error }, { status: 400 });
    }

    const checkUrl = healthCheckUrl?.trim() ? healthCheckUrl.trim() : upstreamUrl.trim();
    const healthUrlCheck = await validateAndResolveUpstreamUrl(checkUrl);
    if (!healthUrlCheck.valid) {
      return NextResponse.json({ error: `Health check URL invalid: ${healthUrlCheck.error}` }, { status: 400 });
    }

    const originCheck = validateHealthCheckSameOrigin(upstreamUrl, checkUrl);
    if (!originCheck.valid) {
      return NextResponse.json({ error: originCheck.error }, { status: 400 });
    }

    const boundedTimeout = Math.min(Math.max(Number(timeoutMs) || DEFAULT_LISTING_TIMEOUT_MS, 1000), MAX_LISTING_TIMEOUT_MS);

    let encryptedSecret: string | null = null;
    let secretLast4: string | null = null;
    if (upstreamSecret && String(upstreamSecret).trim()) {
      const rawSec = String(upstreamSecret).trim();
      encryptedSecret = encryptSecret(rawSec);
      secretLast4 = maskSecretLast4(rawSec);
    }

    // Automated validation: upstream health check must return HTTP 200 within timeout
    const testHeaders: Record<string, string> = {};
    if (upstreamSecret && String(upstreamSecret).trim()) {
      const hName = String(secretHeaderName || 'Authorization').trim();
      testHeaders[hName] =
        hName.toLowerCase() === 'authorization' && !String(upstreamSecret).startsWith('Bearer ')
          ? `Bearer ${String(upstreamSecret).trim()}`
          : String(upstreamSecret).trim();
    }

    let validationStatus = 0;
    const probeStart = Date.now();
    try {
      const probeRes = await safeUpstreamFetch(checkUrl, {
        method: method === 'POST' && !healthCheckUrl ? 'POST' : 'GET',
        headers: testHeaders,
        body: method === 'POST' && !healthCheckUrl ? JSON.stringify({}) : undefined,
        timeoutMs: boundedTimeout,
      });
      validationStatus = probeRes.status;
      if (!probeRes.ok) {
        return NextResponse.json(
          { error: `Upstream validation failed: health check returned HTTP ${probeRes.status}. Must return 200 OK.` },
          { status: 400 }
        );
      }
    } catch (err: any) {
      return NextResponse.json(
        { error: `Upstream validation failed: ${err?.message || 'Timeout, SSRF policy, or unreachable'}` },
        { status: 400 }
      );
    }
    const lastHealthLatencyMs = Date.now() - probeStart;

    const providerId = providerWallet.toLowerCase().slice(2, 12);
    const validCategory: MarketplaceCategory = MARKETPLACE_CATEGORIES.includes(category)
      ? category
      : 'Developer Tools';

    const created = await createMarketplaceListing({
      providerId,
      providerWallet,
      name: String(name).trim(),
      description: String(description).trim(),
      category: validCategory,
      tags: Array.isArray(tags)
        ? tags.map((t) => String(t).trim()).filter(Boolean)
        : String(tags || '')
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
      upstreamUrl: upstreamUrl.trim(),
      healthCheckUrl: checkUrl,
      method: method === 'POST' ? 'POST' : 'GET',
      pathSlug: cleanSlug,
      paramsDescription: String(paramsDescription || 'Query or JSON parameters').trim(),
      exampleRequest: String(exampleRequest || `${method} /api/marketplace/${providerId}/${cleanSlug}`).trim(),
      exampleResponse: String(exampleResponse || '{"ok": true}').trim(),
      priceUsdc: parsedPrice,
      atomicAmount: usdcToAtomic(parsedPrice),
      rateLimitPerMin: Math.min(Math.max(Number(rateLimitPerMin) || 60, 1), 600),
      timeoutMs: boundedTimeout,
      maxTokens: maxTokens ? Math.min(Math.max(Math.floor(Number(maxTokens)), 64), 32768) : null,
      encryptedSecret,
      rawSecret: upstreamSecret && String(upstreamSecret).trim() ? String(upstreamSecret).trim() : null,
      secretHeaderName: encryptedSecret ? String(secretHeaderName || 'Authorization').trim() : null,
      secretLast4,
      lastHealthLatencyMs,
      status: MARKETPLACE_REQUIRE_APPROVAL ? 'pending_approval' : 'live',
    });

    return NextResponse.json({
      success: true,
      validationStatus,
      listing: toPublicListing(created),
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to create marketplace listing' },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, providerWallet, action, priceUsdc, newSecret, secretHeaderName } = body;

    if (!id) {
      return NextResponse.json({ error: 'Listing id is required.' }, { status: 400 });
    }

    if (action === 'report') {
      const updated = await updateMarketplaceListing(id, (l) => {
        l.reportsCount += 1;
        if (l.reportsCount >= 3) {
          l.status = 'flagged';
        }
      });
      if (!updated) return NextResponse.json({ error: 'Listing not found' }, { status: 404 });
      return NextResponse.json({ success: true, listing: toPublicListing(updated) });
    }

    if (!providerWallet || !/^0x[0-9a-fA-F]{40}$/.test(providerWallet)) {
      return NextResponse.json({ error: 'Valid providerWallet required for updates.' }, { status: 400 });
    }

    let ownershipError = false;
    let validationError: string | null = null;

    const updated = await updateMarketplaceListing(
      id,
      (l) => {
        if (l.providerWallet.toLowerCase() !== providerWallet.toLowerCase()) {
          ownershipError = true;
          return;
        }
        if (action === 'pause') l.status = 'paused';
        if (action === 'resume') l.status = MARKETPLACE_REQUIRE_APPROVAL ? 'pending_approval' : 'live';

        if (priceUsdc !== undefined) {
          const p = Number(priceUsdc);
          if (isNaN(p) || p < MIN_LISTING_PRICE_USDC || p > MAX_LISTING_PRICE_USDC) {
            validationError = `priceUsdc must be between $${MIN_LISTING_PRICE_USDC} and $${MAX_LISTING_PRICE_USDC}`;
            return;
          }
          l.priceUsdc = p;
          l.atomicAmount = usdcToAtomic(p);
        }

        if (newSecret && String(newSecret).trim()) {
          const rawSec = String(newSecret).trim();
          l.encryptedSecret = encryptSecret(rawSec);
          l.secretLast4 = maskSecretLast4(rawSec);
          if (secretHeaderName) {
            l.secretHeaderName = String(secretHeaderName).trim();
          }
        }
      },
      newSecret && String(newSecret).trim() ? String(newSecret).trim() : null
    );

    if (ownershipError) {
      return NextResponse.json({ error: 'Forbidden: wallet does not own this listing.' }, { status: 403 });
    }
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }
    if (!updated) {
      return NextResponse.json({ error: 'Listing not found.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, listing: toPublicListing(updated) });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to update listing' }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id') || '';
  const providerWallet = searchParams.get('providerWallet') || '';

  if (!id || !/^0x[0-9a-fA-F]{40}$/.test(providerWallet)) {
    return NextResponse.json({ error: 'Listing id and valid providerWallet required.' }, { status: 400 });
  }

  const deleted = await deleteMarketplaceListing(id, providerWallet);
  if (!deleted) {
    return NextResponse.json({ error: 'Listing not found or unauthorized.' }, { status: 404 });
  }

  return NextResponse.json({ success: true });
}
