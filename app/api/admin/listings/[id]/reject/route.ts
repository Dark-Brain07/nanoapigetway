import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/adminAuth';
import {
  getMarketplaceListingById,
  toPublicListing,
  updateMarketplaceListing,
} from '@/lib/marketplaceDb';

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

  const updated = await updateMarketplaceListing(listing.id, (l) => {
    l.status = 'rejected';
  });

  return NextResponse.json({
    success: true,
    listing: updated ? toPublicListing(updated) : null,
  });
}
