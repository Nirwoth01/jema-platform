'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ApiError, apiRequest, apiUrl } from '@/lib/api';
import { Brand } from './Brand';
import { Icon } from './Icon';

type StoreListing = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  categoryName: string;
  type: 'product' | 'service';
  price: string;
  currency: 'CDF' | 'USD';
  negotiable: boolean;
  locationName: string | null;
  sellerName: string;
  publishedAt: string | null;
  media: { id: string; altText: string | null; sortOrder: number }[];
};

type StoreResponse = {
  seller: {
    id: string;
    slug: string;
    displayName: string;
    description: string | null;
    locationName: string | null;
    listingCount: number;
    createdAt: string;
  };
  items: StoreListing[];
  pagination: { page: number; limit: number; totalItems: number; totalPages: number };
};

function formatPrice(value: string, currency: string): string {
  const [whole, fraction = ''] = value.split('.');
  const grouped = new Intl.NumberFormat('fr-CD').format(BigInt(whole || '0'));
  const decimals = fraction.replace(/0+$/, '');
  return `${grouped}${decimals ? `,${decimals}` : ''} ${currency}`;
}

export function SellerStorefrontExperience({ slug }: { slug: string }) {
  const [result, setResult] = useState<StoreResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    apiRequest<StoreResponse>(`/catalog/sellers/${encodeURIComponent(slug)}?language=fr&page=${page}&limit=12`, {
      signal: controller.signal,
    })
      .then((response) => { if (!controller.signal.aborted) setResult(response); })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) setError(requestError instanceof Error ? requestError.message : 'La boutique est momentanément inaccessible.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [slug, page]);

  return (
    <main className="catalog-page">
      <header className="account-header"><div className="container account-header-inner"><Brand /><Link className="account-back" href="/catalogue"><Icon name="arrow" /> Catalogue</Link></div></header>
      <section className="catalog-content container seller-store-content">
        <Link className="listing-detail-breadcrumb" href="/catalogue"><Icon name="arrow" /> Toutes les annonces</Link>
        {loading && !result ? <div className="catalog-loading"><span className="spinner" /> Chargement de la boutique…</div> : error && !result ? (
          <section className="listing-detail-error"><span><Icon name="bag" /></span><h1>Boutique indisponible.</h1><p>{error}</p><Link className="button button-primary" href="/catalogue">Retour au catalogue <Icon name="arrow-up-right" /></Link></section>
        ) : result ? (
          <>
            <section className="seller-store-hero">
              <div className="seller-store-avatar">{result.seller.displayName.slice(0, 1).toUpperCase()}</div>
              <div className="seller-store-copy">
                <div className="eyebrow"><span className="eyebrow-line" /> BOUTIQUE VÉRIFIÉE</div>
                <h1>{result.seller.displayName}</h1>
                <p>{result.seller.description || 'Découvrez les biens et services proposés par ce vendeur sur Jema.'}</p>
                <div className="seller-store-meta">
                  <span><Icon name="globe" /> {result.seller.locationName || 'RDC'}</span>
                  <span><Icon name="bag" /> {result.seller.listingCount} annonce{result.seller.listingCount === 1 ? '' : 's'}</span>
                  <span><Icon name="check" /> Vendeur vérifié par Jema</span>
                </div>
              </div>
            </section>

            <div className="catalog-results-bar seller-store-results">
              <div><h2>Les annonces de {result.seller.displayName}</h2><span>{result.pagination.totalItems} résultat{result.pagination.totalItems === 1 ? '' : 's'}</span></div>
            </div>
            {error && <div className="catalog-error" role="alert"><span>!</span>{error}</div>}
            {loading ? <div className="catalog-loading"><span className="spinner" /> Mise à jour des annonces…</div> : result.items.length ? (
              <>
                <div className="catalog-grid">
                  {result.items.map((item, index) => (
                    <Link className="catalog-card" href={`/annonce/${item.slug}`} key={item.id}>
                      <div className={`catalog-card-art catalog-art-${index % 4}${item.media?.length ? ' catalog-card-art-photo' : ''}`}>
                        <span className="catalog-card-kind">{item.type === 'service' ? 'SERVICE' : 'BIEN'}</span>
                        {item.media?.[0]
                          ? <img className="catalog-card-photo" src={apiUrl(`/media/${item.media[0].id}`)} alt={item.media[0].altText || item.title} loading="lazy" />
                          : <span className="catalog-card-icon"><Icon name={item.type === 'service' ? 'spark' : 'bag'} /></span>}
                        <span className="catalog-card-place"><Icon name="globe" /> {item.locationName || 'RDC'}</span>
                      </div>
                      <div className="catalog-card-copy">
                        <div className="catalog-card-category">{item.categoryName}</div>
                        <h3>{item.title}</h3>
                        {item.description && <p>{item.description}</p>}
                        <div className="catalog-card-price">{formatPrice(item.price, item.currency)}{item.negotiable && <span>Négociable</span>}</div>
                        <div className="catalog-card-seller"><span>{item.sellerName}</span><span>Publié sur Jema</span></div>
                      </div>
                    </Link>
                  ))}
                </div>
                {result.pagination.totalPages > 1 && <div className="catalog-pagination">
                  <button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Précédent</button>
                  <span>Page {page} sur {result.pagination.totalPages}</span>
                  <button type="button" disabled={page >= result.pagination.totalPages} onClick={() => setPage((current) => current + 1)}>Suivant</button>
                </div>}
              </>
            ) : <section className="catalog-empty"><span className="catalog-empty-icon"><Icon name="bag" /></span><h2>Aucune annonce visible pour le moment.</h2><p>Revenez bientôt pour découvrir les prochaines offres de cette boutique.</p></section>}
          </>
        ) : null}
      </section>
    </main>
  );
}
