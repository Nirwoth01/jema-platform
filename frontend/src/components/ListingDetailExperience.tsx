'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError, apiRequest, apiUrl } from '@/lib/api';
import { Brand } from './Brand';
import { Icon } from './Icon';

type ListingDetail = {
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
  available: boolean;
  conditionCode: 'new' | 'used' | 'refurbished' | null;
  serviceDurationMinutes: number | null;
  locationName: string | null;
  sellerName: string;
  sellerDescription: string | null;
  sellerSlug: string;
  sellerType: 'merchant' | 'platform';
  saleModel: 'marketplace' | 'consignment' | 'jema_owned';
  variants: { id: string; label: string; attributes: Record<string, unknown>; priceOverride: string | null; currencyCode: 'CDF' | 'USD' | null; available: boolean }[];
  publishedAt: string | null;
  media: { id: string; altText: string | null; sortOrder: number }[];
};

type Props = { slug: string };

function formatPrice(value: string, currency: string): string {
  const [whole, fraction = ''] = value.split('.');
  const grouped = new Intl.NumberFormat('fr-CD').format(BigInt(whole || '0'));
  const decimals = fraction.replace(/0+$/, '');
  return `${grouped}${decimals ? `,${decimals}` : ''} ${currency}`;
}

const conditionLabels: Record<NonNullable<ListingDetail['conditionCode']>, string> = {
  new: 'Neuf', used: 'Usagé', refurbished: 'Reconditionné',
};

export function ListingDetailExperience({ slug }: Props) {
  const router = useRouter();
  const [listing, setListing] = useState<ListingDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [inquiry, setInquiry] = useState('');
  const [inquiryBusy, setInquiryBusy] = useState(false);
  const [inquiryError, setInquiryError] = useState('');
  const [loginRequired, setLoginRequired] = useState(false);
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [cartBusy, setCartBusy] = useState(false);
  const [cartError, setCartError] = useState('');
  const [cartAdded, setCartAdded] = useState(false);
  const [cartLoginRequired, setCartLoginRequired] = useState(false);
  const [reportReason, setReportReason] = useState('misleading');
  const [reportDetails, setReportDetails] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState('');
  const [reportLoginRequired, setReportLoginRequired] = useState(false);
  const [reportSubmitted, setReportSubmitted] = useState(false);
  const selectedVariant = listing?.variants?.find((variant) => variant.id === selectedVariantId);
  const displayedPrice = selectedVariant?.priceOverride ?? listing?.price ?? '0';
  const displayedCurrency = selectedVariant?.currencyCode ?? listing?.currency ?? 'CDF';

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<ListingDetail>(`/catalog/listings/${encodeURIComponent(slug)}?language=fr`, { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) { setListing(result); setSelectedVariantId(''); setCartAdded(false); } })
      .catch((requestError: unknown) => {
        if (controller.signal.aborted) return;
        setError(requestError instanceof Error ? requestError.message : 'Cette annonce est indisponible.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [slug]);

  async function contactSeller(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!listing || !inquiry.trim()) return;
    setInquiryBusy(true);
    setInquiryError('');
    setLoginRequired(false);
    try {
      const result = await apiRequest<{ conversationId: string }>(`/messaging/listings/${listing.id}`, {
        method: 'POST', body: JSON.stringify({ body: inquiry.trim() }),
      });
      router.push(`/mon-espace/messages/${result.conversationId}`);
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        setLoginRequired(true);
      } else {
        setInquiryError(requestError instanceof Error ? requestError.message : 'Votre message n’a pas pu être envoyé.');
      }
    } finally {
      setInquiryBusy(false);
    }
  }

  async function addToCart() {
    if (!listing) return;
    if (listing.variants.length && !selectedVariantId) {
      setCartError('Choisissez une variante avant de continuer.');
      return;
    }
    setCartBusy(true);
    setCartError('');
    setCartAdded(false);
    setCartLoginRequired(false);
    try {
      await apiRequest('/cart/items', {
        method: 'POST',
        body: JSON.stringify({ listingId: listing.id, quantity: 1, ...(selectedVariantId ? { variantId: selectedVariantId } : {}) }),
      });
      setCartAdded(true);
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        setCartLoginRequired(true);
      } else {
        setCartError(requestError instanceof Error ? requestError.message : 'L’article n’a pas pu être ajouté au panier.');
      }
    } finally {
      setCartBusy(false);
    }
  }

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!listing) return;
    setReportBusy(true);
    setReportError('');
    setReportLoginRequired(false);
    try {
      await apiRequest(`/reports/listings/${listing.id}`, {
        method: 'POST',
        body: JSON.stringify({ reasonCode: reportReason, details: reportDetails.trim() || undefined }),
      });
      setReportSubmitted(true);
      setReportDetails('');
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) setReportLoginRequired(true);
      else setReportError(requestError instanceof Error ? requestError.message : 'Le signalement n’a pas pu être envoyé.');
    } finally {
      setReportBusy(false);
    }
  }

  return (
    <main className="listing-detail-page">
      <header className="account-header"><div className="container account-header-inner"><Brand /><Link className="account-back" href="/catalogue"><Icon name="arrow" /> Catalogue</Link></div></header>
      <section className="listing-detail-shell container">
        <Link className="listing-detail-breadcrumb" href="/catalogue"><Icon name="arrow" /> Toutes les annonces</Link>
        {loading ? <div className="catalog-loading"><span className="spinner" /> Chargement de l’annonce…</div> : error || !listing ? (
          <section className="listing-detail-error"><span><Icon name="bag" /></span><h1>Annonce indisponible.</h1><p>{error || 'Cette annonce n’existe pas ou n’est plus publiée.'}</p><Link className="button button-primary" href="/catalogue">Retour au catalogue <Icon name="arrow-up-right" /></Link></section>
        ) : (
          <div className="listing-detail-grid">
            <div className="listing-detail-gallery">
              <section className={`listing-detail-art catalog-art-${listing.type === 'service' ? '2' : '0'}${listing.media?.length ? ' listing-detail-art-photo' : ''}`}>
                {listing.media?.length ? <img className="listing-detail-photo" src={apiUrl(`/media/${(listing.media.find((image) => image.id === selectedImageId) ?? listing.media[0])!.id}`)} alt={(listing.media.find((image) => image.id === selectedImageId) ?? listing.media[0])!.altText || listing.title} /> : <span className="listing-detail-art-icon"><Icon name={listing.type === 'service' ? 'spark' : 'bag'} /></span>}
                <span className="catalog-card-kind">{listing.type === 'service' ? 'SERVICE' : 'BIEN'}</span>
                <span className="catalog-card-place"><Icon name="globe" /> {listing.locationName || 'RDC'}</span>
                <span className="listing-detail-art-caption">JEMA · {listing.categoryName}</span>
              </section>
              {listing.media?.length > 1 && <div className="listing-detail-thumbnails" aria-label="Photos de l’annonce">{listing.media.map((image) => <button key={image.id} type="button" className={image.id === (selectedImageId ?? listing.media[0]?.id) ? 'active' : ''} aria-label={`Afficher ${image.altText || 'la photo'}`} onClick={() => setSelectedImageId(image.id)}><img src={apiUrl(`/media/${image.id}`)} alt="" loading="lazy" /></button>)}</div>}
            </div>
            <section className="listing-detail-copy">
              <div className="catalog-card-category">{listing.categoryName}</div>
              <h1>{listing.title}</h1>
              <div className="listing-detail-price">{formatPrice(displayedPrice, displayedCurrency)}{listing.negotiable && <span>Négociable</span>}</div>
              <div className="listing-detail-divider" />
              <h2>Description</h2>
              <p className="listing-detail-description">{listing.description || 'Le vendeur n’a pas ajouté de description.'}</p>
              <div className="listing-detail-facts">
                <div><span>Type</span><strong>{listing.type === 'service' ? 'Service' : 'Bien'}</strong></div>
                {listing.conditionCode && <div><span>État</span><strong>{conditionLabels[listing.conditionCode]}</strong></div>}
                {listing.serviceDurationMinutes && <div><span>Durée indicative</span><strong>{listing.serviceDurationMinutes} minutes</strong></div>}
                <div><span>Zone</span><strong>{listing.locationName || 'RDC'}</strong></div>
              </div>
              <section className="listing-detail-seller">
                <div className="listing-seller-avatar">{listing.sellerName.slice(0, 1).toUpperCase()}</div>
                <div><span>PROPOSÉ PAR</span><Link className="listing-seller-name-link" href={`/vendeur/${listing.sellerSlug}`}>{listing.sellerName}</Link>{listing.sellerDescription && <p>{listing.sellerDescription}</p>}</div>
                <span className="listing-seller-verified"><Icon name="check" /> Vérifié</span>
              </section>
              {listing.type === 'product' && ['marketplace', 'jema_owned'].includes(listing.saleModel) && <section className="listing-cart-box">
                <div><span>ACHAT</span><h2>Ajouter ce bien au panier</h2><p>Le vendeur confirme la disponibilité avant la commande.</p></div>
                {listing.variants?.length > 0 && <label className="seller-field"><span>Variante</span><select value={selectedVariantId} onChange={(event) => { setSelectedVariantId(event.target.value); setCartError(''); setCartAdded(false); }} required><option value="">Choisir une variante</option>{listing.variants.map((variant) => <option key={variant.id} value={variant.id} disabled={!variant.available}>{variant.label}{variant.priceOverride ? ` · ${formatPrice(variant.priceOverride, variant.currencyCode ?? listing.currency)}` : ''}{!variant.available ? ' · Épuisée' : ''}</option>)}</select></label>}
                {listing.variants?.length > 0 && listing.variants.every((variant) => !variant.available) && <small className="listing-contact-error" role="status">Toutes les variantes sont momentanément épuisées.</small>}
                {!listing.variants?.length && !listing.available && <small className="listing-contact-error" role="status">Ce bien est momentanément épuisé.</small>}
                {cartError && <small className="listing-contact-error" role="alert">{cartError}</small>}
                {cartLoginRequired && <small className="listing-contact-login">Connectez-vous pour ajouter cet article. <Link href="/connexion">Se connecter</Link></small>}
                {cartAdded && <small className="listing-cart-success" role="status">Ajouté au panier. <Link href="/panier">Voir mon panier</Link></small>}
                <button className="button button-primary" type="button" onClick={() => void addToCart()} disabled={cartBusy || (Boolean(listing.variants?.length) && !selectedVariantId) || (!listing.variants?.length && !listing.available)}>{cartBusy ? 'Ajout…' : 'Ajouter au panier'} <Icon name="arrow-up-right" /></button>
              </section>}
              {listing.sellerType === 'merchant' && <section className="listing-contact-box">
                <div><span>UNE QUESTION ?</span><h2>Écrivez à {listing.sellerName}.</h2><p>Votre message ouvrira une conversation privée au sujet de cette annonce.</p></div>
                <form onSubmit={(event) => void contactSeller(event)}>
                  <label className="sr-only" htmlFor="listing-inquiry">Votre message au vendeur</label>
                  <textarea id="listing-inquiry" value={inquiry} onChange={(event) => setInquiry(event.target.value)} minLength={5} maxLength={4000} rows={3} required placeholder="Bonjour, je souhaite en savoir plus sur cette annonce…" />
                  {inquiryError && <small className="listing-contact-error" role="alert">{inquiryError}</small>}
                  {loginRequired && <small className="listing-contact-login">Connectez-vous pour envoyer votre message. <Link href="/connexion">Se connecter</Link></small>}
                  <button className="button button-primary" type="submit" disabled={inquiryBusy || inquiry.trim().length < 5}>{inquiryBusy ? 'Envoi…' : 'Contacter le vendeur'} <Icon name="arrow-up-right" /></button>
                </form>
              </section>}
              <details className="listing-report-panel">
                <summary><Icon name="shield" /> Signaler cette annonce</summary>
                {reportSubmitted ? <div className="listing-report-success" role="status"><span>Merci, votre signalement a été transmis à l’équipe Jema.</span><Link href="/mon-espace/signalements">Suivre mes signalements</Link></div> : <form onSubmit={(event) => void submitReport(event)}>
                  <p>Signalez un contenu qui enfreint les règles de la plateforme. Votre identité ne sera pas communiquée au vendeur.</p>
                  <label><span>Motif</span><select value={reportReason} onChange={(event) => setReportReason(event.target.value)}>
                    <option value="misleading">Information trompeuse</option>
                    <option value="prohibited_goods">Article interdit</option>
                    <option value="counterfeit">Contrefaçon ou fraude</option>
                    <option value="incorrect_category">Mauvaise catégorie</option>
                    <option value="duplicate">Annonce en double</option>
                    <option value="inappropriate">Contenu inapproprié</option>
                    <option value="other">Autre motif</option>
                  </select></label>
                  <label><span>Détails {reportReason === 'other' ? '(obligatoires)' : '(facultatifs)'}</span><textarea value={reportDetails} onChange={(event) => setReportDetails(event.target.value)} maxLength={1000} rows={3} required={reportReason === 'other'} placeholder="Décrivez brièvement ce qui vous préoccupe…" /></label>
                  {reportError && <small className="listing-contact-error" role="alert">{reportError}</small>}
                  {reportLoginRequired && <small className="listing-contact-login">Connectez-vous pour signaler une annonce. <Link href="/connexion">Se connecter</Link></small>}
                  <button className="button button-quiet" type="submit" disabled={reportBusy}>{reportBusy ? 'Transmission…' : 'Envoyer le signalement'}</button>
                </form>}
              </details>
              {listing.publishedAt && <small className="listing-detail-date">Publié le {new Intl.DateTimeFormat('fr-CD', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(listing.publishedAt))}</small>}
            </section>
          </div>
        )}
      </section>
    </main>
  );
}
