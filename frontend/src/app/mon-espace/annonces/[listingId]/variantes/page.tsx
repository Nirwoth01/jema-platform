import { SellerVariantsManager } from '@/components/SellerVariantsManager';

export default async function SellerVariantsPage({ params }: { params: Promise<{ listingId: string }> }) {
  const { listingId } = await params;
  return <SellerVariantsManager listingId={listingId} />;
}
