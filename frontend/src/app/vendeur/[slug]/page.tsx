import { SellerStorefrontExperience } from '@/components/SellerStorefrontExperience';

export default async function PublicSellerPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <SellerStorefrontExperience key={slug} slug={slug} />;
}
