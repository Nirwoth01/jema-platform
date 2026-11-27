import { SellerListingForm } from '@/components/SellerListingForm';

export default async function EditSellerListingPage({ params }: { params: Promise<{ listingId: string }> }) {
  const { listingId } = await params;
  return <SellerListingForm listingId={listingId} />;
}
