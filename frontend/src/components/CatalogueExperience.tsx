'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ApiError, apiRequest, apiUrl } from '@/lib/api';
import { Icon } from './Icon';

type CatalogCategory = {
  id: string;
  slug: string;
  name: string;
  kind: 'product' | 'service' | 'both';
};

type CatalogSeller = {
  slug: string;
  displayName: string;
  listingCount: number;
};

type CatalogListing = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  categorySlug: string;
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

type CatalogResponse = {
  items: CatalogListing[];
  pagination: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
};

type Filters = {
  q: string;
  category: string;
  seller: string;
  location: string;
  type: string;
  currency: string;
  minPrice: string;
  maxPrice: string;
  sort: string;
  availableOnly: boolean;
};

const initialFilters: Filters = {
  q: '',
  category: '',
  seller: '',
  location: '',
  type: '',
  currency: '',
  minPrice: '',
  maxPrice: '',
  sort: 'recent',
  availableOnly: false,
};

function formatPrice(value: string, currency: string): string {
  const [whole, fraction = ''] = value.split('.');
  const grouped = new Intl.NumberFormat('fr-CD').format(BigInt(whole || '0'));
  const decimals = fraction.replace(/0+$/, '');
  return `${grouped}${decimals ? `,${decimals}` : ''} ${currency}`;
}

function locationSlug(value: string): string {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100);
}

function apiMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 0) {
    return 'Le catalogue est momentanément inaccessible. Vérifiez que l’API Jema est démarrée.';
  }
  return error instanceof Error ? error.message : 'Le catalogue n’a pas pu être chargé.';
}

export function CatalogueExperience() {
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [sellers, setSellers] = useState<CatalogSeller[]>([]);
  const [items, setItems] = useState<CatalogListing[]>([]);
  const [pagination, setPagination] = useState<CatalogResponse['pagination'] | null>(null);
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<CatalogSeller[]>('/catalog/sellers', { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setSellers(result);
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) setError(apiMessage(requestError));
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const parameters = new URLSearchParams({ language: 'fr' });
    if (filters.type) parameters.set('type', filters.type);

    apiRequest<CatalogCategory[]>(`/catalog/categories?${parameters.toString()}`, {
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) setCategories(result);
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) setError(apiMessage(requestError));
      });

    return () => controller.abort();
  }, [filters.type]);

  useEffect(() => {
    const controller = new AbortController();
    const parameters = new URLSearchParams({ language: 'fr', page: String(page), limit: '12' });
    if (filters.q) parameters.set('q', filters.q);
    if (filters.category) parameters.set('category', filters.category);
    if (filters.seller) parameters.set('seller', filters.seller);
    const zoneSlug = locationSlug(filters.location);
    if (zoneSlug) parameters.set('location', zoneSlug);
    if (filters.type) parameters.set('type', filters.type);
    if (filters.currency) parameters.set('currency', filters.currency);
    if (filters.minPrice) parameters.set('minPrice', filters.minPrice);
    if (filters.maxPrice) parameters.set('maxPrice', filters.maxPrice);
    if (filters.sort) parameters.set('sort', filters.sort);
    if (filters.availableOnly) parameters.set('availableOnly', 'true');

    setLoading(true);
    setError('');
    apiRequest<CatalogResponse>(`/catalog/listings?${parameters.toString()}`, {
      signal: controller.signal,
    })
      .then((result) => {
        if (controller.signal.aborted) return;
        setItems(result.items);
        setPagination(result.pagination);
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) setError(apiMessage(requestError));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [filters, page]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setFilters((current) => ({ ...current, q: searchInput.trim() }));
  }

  function updateFilter<K extends keyof Filters>(key: K, value: Filters[K]) {
    setPage(1);
    setFilters((current) => ({ ...current, [key]: value }));
  }

  function resetFilters() {
    setSearchInput('');
    setPage(1);
    setFilters(initialFilters);
  }

  return (
    <div className="catalog-content container">
      <div className="catalog-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-line" /> LA PLACE DE MARCHÉ JEMA</div>
          <h1>Les bonnes trouvailles<br /><em>commencent ici.</em></h1>
          <p>Parcourez les biens et services proposés près de chez vous, partout en RDC.</p>
        </div>
        <div className="catalog-heading-note">
          <span className="catalog-live-dot" />
          <span><strong>Un marché ouvert</strong><small>En francs congolais et en dollars</small></span>
        </div>
      </div>

      <form className="catalog-filters" onSubmit={submitSearch}>
        <label className="catalog-search">
          <span className="sr-only">Rechercher dans le catalogue</span>
          <Icon name="search" />
          <input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Que recherchez-vous ?"
            maxLength={120}
          />
          <button className="catalog-search-button" type="submit">Rechercher</button>
        </label>

        <div className="catalog-filter-row">
          <label className="catalog-select">
            <span>Type d’annonce</span>
            <select value={filters.type} onChange={(event) => {
              setPage(1);
              setFilters((current) => ({
                ...current,
                type: event.target.value,
                category: '',
                ...(event.target.value === 'service' ? { availableOnly: false } : {}),
              }));
            }}>
              <option value="">Biens et services</option>
              <option value="product">Biens</option>
              <option value="service">Services</option>
            </select>
          </label>
          <label className="catalog-select">
            <span>Catégorie</span>
            <select value={filters.category} onChange={(event) => updateFilter('category', event.target.value)}>
              <option value="">Toutes les catégories</option>
              {categories.map((category) => <option key={category.id} value={category.slug}>{category.name}</option>)}
            </select>
          </label>
          <label className="catalog-select">
            <span>Vendeur</span>
            <select value={filters.seller} onChange={(event) => updateFilter('seller', event.target.value)}>
              <option value="">Tous les vendeurs</option>
              {sellers.map((seller) => (
                <option key={seller.slug} value={seller.slug}>
                  {seller.displayName} ({seller.listingCount})
                </option>
              ))}
            </select>
          </label>
          <label className="catalog-select">
            <span>Zone</span>
            <input value={filters.location} onChange={(event) => updateFilter('location', event.target.value)} maxLength={100} placeholder="Ville ou province" />
          </label>
          <label className="catalog-stock-filter">
            <span>Disponibilité</span>
            <span className="catalog-stock-control">
              <input
                type="checkbox"
                checked={filters.availableOnly}
                disabled={filters.type === 'service'}
                onChange={(event) => updateFilter('availableOnly', event.target.checked)}
              />
              Biens en stock
            </span>
          </label>
          <label className="catalog-select">
            <span>Devise</span>
            <select value={filters.currency} onChange={(event) => {
              const currency = event.target.value;
              setPage(1);
              setFilters((current) => ({ ...current, currency, ...(!currency ? { minPrice: '', maxPrice: '' } : {}) }));
            }}>
              <option value="">Toutes les devises</option>
              <option value="CDF">Franc congolais (CDF)</option>
              <option value="USD">Dollar américain (USD)</option>
            </select>
          </label>
          <label className="catalog-select">
            <span>Prix minimum</span>
            <input type="number" min="0" step={filters.currency === 'CDF' ? '1' : '0.01'} value={filters.minPrice} onChange={(event) => updateFilter('minPrice', event.target.value)} disabled={!filters.currency} placeholder={filters.currency ? '0' : 'Choisir une devise'} />
          </label>
          <label className="catalog-select">
            <span>Prix maximum</span>
            <input type="number" min="0" step={filters.currency === 'CDF' ? '1' : '0.01'} value={filters.maxPrice} onChange={(event) => updateFilter('maxPrice', event.target.value)} disabled={!filters.currency} placeholder={filters.currency ? 'Aucun plafond' : 'Choisir une devise'} />
          </label>
          <label className="catalog-select">
            <span>Trier par</span>
            <select value={filters.sort} onChange={(event) => updateFilter('sort', event.target.value)}>
              <option value="recent">Plus récents</option>
              <option value="price_asc">Prix croissant</option>
              <option value="price_desc">Prix décroissant</option>
            </select>
          </label>
        </div>
      </form>

      <div className="catalog-results-bar">
        <div><h2>À découvrir</h2><span>{pagination?.totalItems ?? 0} annonce{pagination?.totalItems === 1 ? '' : 's'}</span></div>
        {(filters.q || filters.category || filters.seller || filters.location || filters.type || filters.currency || filters.minPrice || filters.maxPrice || filters.availableOnly) && (
          <button className="catalog-reset" type="button" onClick={resetFilters}>Effacer les filtres</button>
        )}
      </div>

      {error && <div className="catalog-error" role="alert"><span>!</span>{error}</div>}

      {loading ? (
        <div className="catalog-loading"><span className="spinner" /> Chargement du catalogue…</div>
      ) : items.length > 0 ? (
        <>
          <div className="catalog-grid">
            {items.map((item, index) => (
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
          {pagination && pagination.totalPages > 1 && (
            <div className="catalog-pagination">
              <button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Précédent</button>
              <span>Page {page} sur {pagination.totalPages}</span>
              <button type="button" disabled={page >= pagination.totalPages} onClick={() => setPage((current) => current + 1)}>Suivant</button>
            </div>
          )}
        </>
      ) : !error ? (
        <section className="catalog-empty">
          <span className="catalog-empty-icon"><Icon name="bag" /></span>
          <h2>Le catalogue se remplit.</h2>
          <p>Aucune annonce ne correspond à votre recherche pour le moment. Vous pouvez revenir plus tard ou rejoindre Jema pour préparer la suite.</p>
          <div>
            <button className="button button-quiet" type="button" onClick={resetFilters}>Voir toutes les annonces</button>
            <Link className="button button-primary" href="/inscription">Créer un compte <Icon name="arrow-up-right" /></Link>
          </div>
        </section>
      ) : null}
    </div>
  );
}
