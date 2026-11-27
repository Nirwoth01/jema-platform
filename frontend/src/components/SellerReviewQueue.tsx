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

type ReportReviewItem = {
  id: string;
  reasonCode: string;
  reasonLabel: string;
  details: string | null;
  status: 'open' | 'reviewing';
  createdAt: string;
  targetTitle: string | null;
  targetSlug: string | null;
  targetStatus: string | null;
  reporterName: string;
  assignedToName: string | null;
  assignedToMe: boolean;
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
  const [reports, setReports] = useState<ReportReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState('');

  const loadQueue = useCallback(async () => {
    setError('');
    try {
      const [result, reportItems] = await Promise.all([
        apiRequest<ReviewQueue>('/seller/review/queue'),
        apiRequest<ReportReviewItem[]>('/seller/review/reports'),
      ]);
      setQueue(result);
      setReports(reportItems);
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

  async function claimReport(reportId: string) {
    const key = `reports:${reportId}`;
    setBusyKey(key);
    setError('');
    try {
      await apiRequest(`/seller/review/reports/${reportId}/claim`, { method: 'POST' });
      await loadQueue();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusyKey('');
    }
  }

  async function releaseReport(reportId: string) {
    const key = `reports:${reportId}`;
    setBusyKey(key);
    setError('');
    try {
      await apiRequest(`/seller/review/reports/${reportId}/release`, { method: 'POST' });
      await loadQueue();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusyKey('');
    }
  }

  async function resolveReport(reportId: string, decision: 'dismiss' | 'hide-listing') {
    const key = `reports:${reportId}`;
    const reviewerNote = notes[key]?.trim() ?? '';
    if (reviewerNote.length < 5) {
      setError('Ajoutez une note d’au moins 5 caractères pour traiter le signalement.');
      return;
    }
    setBusyKey(key);
    setError('');
    try {
      await apiRequest(`/seller/review/reports/${reportId}/${decision}`, {
        method: 'POST', body: JSON.stringify({ reviewerNote }),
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
        <div className="seller-review-heading"><div className="eyebrow"><span className="eyebrow-line" /> OUTILS INTERNES JEMA</div><h1>La file de<br /><em>révision.</em></h1><p>Examinez les vendeurs et annonces, puis traitez les signalements de la communauté. Chaque décision est consignée dans le journal de modération.</p></div>
        {error && <div className="form-error seller-review-error" role="alert"><span className="error-mark">!</span><span>{error}</span></div>}
        {loading ? <div className="account-loading"><span className="spinner" /> Chargement de la file…</div> : error && !queue.sellers.length && !queue.listings.length && !reports.length ? (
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
            <section className="seller-review-section seller-review-reports">
              <div className="seller-review-section-head"><div><span>03 · CONFIANCE ET SÉCURITÉ</span><h2>Signalements d’annonces</h2></div><b>{reports.length}</b></div>
              {reports.length ? <div className="seller-review-report-grid">{reports.map((report) => {
                const key = `reports:${report.id}`;
                return <article className="seller-review-card seller-report-card" key={report.id}>
                  <div className="seller-review-card-top"><span className={`seller-report-status report-${report.status}`}>{report.status === 'open' ? 'À PRENDRE' : report.assignedToMe ? 'À VOUS' : 'EN EXAMEN'}</span><small>{new Intl.DateTimeFormat('fr-CD', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(report.createdAt))}</small></div>
                  <h3>{report.targetTitle || 'Annonce indisponible'}</h3>
                  <div className="seller-review-contact"><span>{report.reasonLabel}</span><span>Signalé par {report.reporterName}</span></div>
                  {report.details && <p>{report.details}</p>}
                  {report.targetSlug && <Link className="seller-report-target" href={`/annonce/${encodeURIComponent(report.targetSlug)}`} target="_blank" rel="noreferrer">Ouvrir l’annonce <span aria-hidden="true">↗</span></Link>}
                  {report.status === 'open' && <button className="seller-report-claim" type="button" onClick={() => void claimReport(report.id)} disabled={busyKey === key}>{busyKey === key ? 'Prise en charge…' : 'Prendre en charge'}</button>}
                  {report.status === 'reviewing' && !report.assignedToMe && <div className="seller-review-dependency"><Icon name="shield" /> Pris en charge par {report.assignedToName || 'un autre modérateur'}.</div>}
                  {report.status === 'reviewing' && report.assignedToMe && <>
                    <label className="seller-field"><span>Note de décision <small>Obligatoire</small></span><textarea value={notes[key] ?? ''} onChange={(event) => setNotes((current) => ({ ...current, [key]: event.target.value }))} rows={2} maxLength={1000} placeholder="Expliquez brièvement la décision au journal de modération." /></label>
                    <div className="seller-review-actions seller-report-actions"><button type="button" onClick={() => void resolveReport(report.id, 'dismiss')} disabled={busyKey === key}>Classer sans suite</button><button className="seller-review-approve" type="button" onClick={() => void resolveReport(report.id, 'hide-listing')} disabled={busyKey === key || report.targetStatus !== 'published'}>{busyKey === key ? 'Enregistrement…' : 'Masquer l’annonce'} <Icon name="shield" /></button></div>
                    <button className="seller-report-claim" type="button" onClick={() => void releaseReport(report.id)} disabled={busyKey === key}>{busyKey === key ? 'Libération…' : 'Libérer le signalement'}</button>
                    {report.targetStatus !== 'published' && <small className="seller-review-no-media">L’annonce n’est déjà plus publiée.</small>}
                  </>}
                </article>;
              })}</div> : <div className="seller-review-no-items">Aucun signalement à examiner.</div>}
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
