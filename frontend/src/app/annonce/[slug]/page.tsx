import { ListingDetailExperience } from '@/components/ListingDetailExperience';

export default async function ListingDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ListingDetailExperience slug={slug} />;
}
