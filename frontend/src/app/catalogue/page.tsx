import type { Metadata } from 'next';
import { CatalogueExperience } from '@/components/CatalogueExperience';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';

export const metadata: Metadata = { title: 'Catalogue' };

export default function CataloguePage() {
  return (
    <>
      <SiteHeader />
      <main className="catalog-page"><CatalogueExperience /></main>
      <SiteFooter />
    </>
  );
}
