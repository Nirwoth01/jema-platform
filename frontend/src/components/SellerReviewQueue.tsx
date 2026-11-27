'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError, apiRequest, apiUrl } from '@/lib/api';
import { Brand } from './Brand';
import { Icon } from './Icon';

type SellerReviewItem = {
  id: string;
  displayName: string;
  slug: string;
  description: string | null;
  caseId: string;
  submittedAt: string;
  firstName: string;
  lastName: string | null;
  email: string | null;
  phoneE164: string | null;
};

type ListingReviewItem = {
  id: string;
  title: string;
  description: string | null;
  listingType: 'product' | 'service';
  categorySlug: string;
  price: string;
  currencyCode: 'CDF' | 'USD';
  priceNegotiable: boolean;
  sellerName: string;
  sellerVerificationStatus: string;
  createdAt: string;
  media: { id: string; altText: string | null; sortOrder: number }[];
};

type ReviewQueue = { sellers: SellerReviewItem[]; listings: ListingReviewItem[] };
type Decision = 'approve' | 'reject';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'La file de révision est momentanément inaccessible.';
}

function formatPrice(value: string, currency: string): string {
  const [whole, fraction = ''] = value.split('.');
  const grouped = new Intl.NumberFormat('fr-CD').format(BigInt(whole || '0'));
  const decimals = fraction.replace(/0+$/, '');
  return `${grouped}${decimals ? `,${decimals}` : ''} ${currency}`;
}

export function SellerReviewQueue() {
  const router = useRouter();
  const [queue, setQueue] = useState<ReviewQueue>({ sellers: [], listings: [] });
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState('');

  const loadQueue = useCallback(async () => {
    setError('');
    try {
      const result = await apiRequest<ReviewQueue>('/seller/review/queue');
      setQueue(result);
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        router.replace('/connexion');
        return;
      }
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { void loadQueue(); }, [loadQueue]);

  async function decide(kind: 'sellers' | 'listings', id: string, decision: Decision) {
    const key = `${kind}:${id}`;
    const reviewerNote = notes[key]?.trim() ?? '';
    if (decision === 'reject' && reviewerNote.length < 5) {
      setError('Pour refuser une demande, ajoutez un motif d’au moins 5 caractères.');
      return;
    }
    const route = kind === 'sellers' ? 'sellers' : 'listings';
    setBusyKey(key);
    setError('');
    try {
      await apiRequest(`/seller/review/${route}/${id}/${decision}`, {
        method: 'POST',
        body: JSON.stringify(reviewerNote ? { reviewerNote } : {}),
      });
      setNotes((current) => { const next = { ...current }; delete next[key]; return next; });
      await loadQueue();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusyKey('');
    }
  }

  return (
    <main className="seller-review-page">
      <header className="account-header"><div className="container account-header-inner"><Brand /><Link className="account-back" href="/mon-espace"><Icon name="arrow" /> Mon espace</Link></div></header>
      <section className="seller-review-shell container">
        <div className="seller-review-heading"><div className="eyebrow"><span className="eyebrow-line" /> OUTILS INTERNES JEMA</div><h1>La file de<br /><em>révision.</em></h1><p>Examinez les espaces vendeurs et les annonces avant leur publication. Chaque décision est enregistrée dans le journal de modération.</p></div>
        {error && <div className="form-error seller-review-error" role="alert"><span className="error-mark">!</span><span>{error}</span></div>}
        {loading ? <div className="account-loading"><span className="spinner" /> Chargement de la file…</div> : error && !queue.sellers.length && !queue.listings.length ? (
          <section className="seller-review-empty"><Icon name="shield" /><h2>La file n’est pas accessible.</h2><p>{error}</p><Link className="button button-quiet" href="/mon-espace">Retour à mon espace</Link></section>
        ) : (
          <div className="seller-review-columns">
            <section className="seller-review-section">
              <div className="seller-review-section-head"><div><span>01 · IDENTITÉ COMMERCIALE</span><h2>Espaces vendeurs</h2></div><b>{queue.sellers.length}</b></div>
              {queue.sellers.length ? queue.sellers.map((seller) => {
                const key = `sellers:${seller.id}`;
                return (
                  <article className="seller-review-card" key={seller.id}>
                    <div className="seller-review-card-top"><span className="seller-review-kind">BOUTIQUE</span><small>Reçue le {new Intl.DateTimeFormat('fr-CD', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(seller.submittedAt))}</small></div>
                    <h3>{seller.displayName}</h3>
                    <p>{seller.description || 'Aucune description fournie.'}</p>
                    <div className="seller-review-contact"><span>{[seller.firstName, seller.lastName].filter(Boolean).join(' ')}</span><span>{seller.email ?? seller.phoneE164 ?? 'Contact non renseigné'}</span></div>
                    <label className="seller-field"><span>Note de décision <small>Obligatoire en cas de refus</small></span><textarea value={notes[key] ?? ''} onChange={(event) => setNotes((current) => ({ ...current, [key]: event.target.value }))} rows={2} maxLength={1000} placeholder="Ex. Merci d’ajouter une description plus précise de votre activité." /></label>
                    <div className="seller-review-actions"><button type="button" onClick={() => void decide('sellers', seller.id, 'reject')} disabled={busyKey === key}>Demander une correction</button><button className="seller-review-approve" type="button" onClick={() => void decide('sellers', seller.id, 'approve')} disabled={busyKey === key}>{busyKey === key ? 'Enregistrement…' : 'Vérifier le vendeur'} <Icon name="check" /></button></div>
                  </article>
                );
              }) : <div className="seller-review-no-items">Aucun espace vendeur à examiner.</div>}
            </section>

            <section className="seller-review-section">
              <div className="seller-review-section-head"><div><span>02 · CONTENU DU CATALOGUE</span><h2>Annonces</h2></div><b>{queue.listings.length}</b></div>
              {queue.listings.length ? queue.listings.map((listing) => {
                const key = `listings:${listing.id}`;
                const sellerReady = listing.sellerVerificationStatus === 'verified';
                return (
                  <article className="seller-review-card" key={listing.id}>
                    <div className="seller-review-card-top"><span className="seller-review-kind">{listing.listingType === 'service' ? 'SERVICE' : 'BIEN'}</span><small>{listing.categorySlug.replaceAll('-', ' ')}</small></div>
                    <h3>{listing.title}</h3>
                    <p>{listing.description || 'Aucune description fournie.'}</p>
                    {listing.media?.length ? <div className="seller-review-media-grid">{listing.media.map((image) => <ReviewImagePreview key={image.id} listingId={listing.id} imageId={image.id} alt={image.altText || listing.title} />)}</div> : <small className="seller-review-no-media">Aucune photo jointe.</small>}
                    <div className="seller-review-contact"><span>{listing.sellerName}</span><strong>{formatPrice(listing.price, listing.currencyCode)}{listing.priceNegotiable ? ' · négociable' : ''}</strong></div>
                    {!sellerReady && <div className="seller-review-dependency"><Icon name="shield" /> Le vendeur doit d’abord être vérifié.</div>}
                    <label className="seller-field"><span>Note de décision <small>Obligatoire en cas de refus</small></span><textarea value={notes[key] ?? ''} onChange={(event) => setNotes((current) => ({ ...current, [key]: event.target.value }))} rows={2} maxLength={1000} placeholder="Ex. Le titre ne correspond pas à la description." /></label>
                    <div className="seller-review-actions"><button type="button" onClick={() => void decide('listings', listing.id, 'reject')} disabled={busyKey === key}>Refuser</button><button className="seller-review-approve" type="button" onClick={() => void decide('listings', listing.id, 'approve')} disabled={busyKey === key || !sellerReady}>{busyKey === key ? 'Enregistrement…' : 'Publier l’annonce'} <Icon name="check" /></button></div>
                  </article>
                );
              }) : <div className="seller-review-no-items">Aucune annonce à examiner.</div>}
            </section>
          </div>
        )}
      </section>
    </main>
  );
}

function ReviewImagePreview({ listingId, imageId, alt }: { listingId: string; imageId: string; alt: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = '';
    fetch(apiUrl(`/seller/review/listings/${listingId}/media/${imageId}`), {
      credentials: 'include', cache: 'no-store', signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) throw new Error('Image indisponible');
      objectUrl = URL.createObjectURL(await response.blob());
      if (!controller.signal.aborted) setSrc(objectUrl);
    }).catch(() => undefined);
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [imageId, listingId]);
  return src ? <img src={src} alt={alt} /> : <div className="seller-review-media-placeholder">Chargement…</div>;
}
