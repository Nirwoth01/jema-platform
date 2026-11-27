'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError, apiRequest, type JemaUser } from '@/lib/api';
import { Brand } from '@/components/Brand';
import { NotificationBell } from '@/components/NotificationBell';
import { Icon } from '@/components/Icon';

type SellerProfile = {
  id: string;
  displayName: string;
  slug: string;
  description: string | null;
  defaultCurrencyCode: 'CDF' | 'USD';
  profileStatus: 'pending' | 'active' | 'suspended' | 'closed';
  verificationStatus: 'not_started' | 'pending' | 'verified' | 'rejected' | 'expired';
  verificationNote?: string | null;
};

type SellerListing = {
  id: string;
  slug: string;
  categorySlug: string;
  title: string;
  description: string | null;
  listingType: 'product' | 'service';
  status: 'draft' | 'pending_review' | 'published' | 'paused' | 'rejected' | 'archived' | 'sold_out';
  price: string;
  currencyCode: 'CDF' | 'USD';
  priceNegotiable: boolean;
  conditionCode: 'new' | 'used' | 'refurbished' | null;
  moderationNote?: string | null;
  serviceDurationMinutes: number | null;
  stockQuantity: number | null;
  stockReservedQuantity: number | null;
  hasActiveVariants: boolean;
  createdAt: string;
  updatedAt: string;
};

type SellerWorkspace = {
  profile: SellerProfile | null;
  listings: SellerListing[];
  counts: { total: number; draft: number; pendingReview: number; published: number; paused: number; rejected: number };
};

const statusLabels: Record<SellerListing['status'], string> = {
  draft: 'Brouillon', pending_review: 'En révision', published: 'Publiée', paused: 'En pause',
  rejected: 'À corriger', archived: 'Archivée', sold_out: 'Épuisée',
};

const verificationMessages: Record<SellerProfile['verificationStatus'], string> = {
  not_started: 'La vérification de votre espace vendeur reste à démarrer.',
  pending: 'Votre espace est en cours de vérification par Jema. Les annonces ne seront visibles qu’après validation.',
  verified: 'Votre espace vendeur est vérifié. Les annonces publiées peuvent apparaître dans le catalogue.',
  rejected: 'La demande de vérification doit être corrigée avant de présenter à nouveau votre espace.',
  expired: 'La vérification de votre espace vendeur a expiré.',
};

function formatPrice(value: string, currency: string): string {
  const [whole, fraction = ''] = value.split('.');
  const grouped = new Intl.NumberFormat('fr-CD').format(BigInt(whole || '0'));
  const decimals = fraction.replace(/0+$/, '');
  return `${grouped}${decimals ? `,${decimals}` : ''} ${currency}`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Une erreur est survenue. Réessayez.';
}

export default function AccountPage() {
  const router = useRouter();
  const [user, setUser] = useState<JemaUser | null>(null);
  const [workspace, setWorkspace] = useState<SellerWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [busyListingId, setBusyListingId] = useState('');
  const [stockEditingId, setStockEditingId] = useState('');
  const [stockInput, setStockInput] = useState('');
  const [busyStockId, setBusyStockId] = useState('');
  const [error, setError] = useState('');

  const loadAccount = useCallback(async () => {
    setError('');
    try {
      const [currentUser, sellerWorkspace] = await Promise.all([
        apiRequest<JemaUser>('/users/me'),
        apiRequest<SellerWorkspace>('/seller/me'),
      ]);
      setUser(currentUser);
      setWorkspace(sellerWorkspace);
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

  useEffect(() => { void loadAccount(); }, [loadAccount]);

  async function logout() {
    setSigningOut(true);
    try {
      await apiRequest('/auth/logout', { method: 'POST', body: JSON.stringify({}) });
      router.replace('/');
    } catch (requestError) {
      setError(errorMessage(requestError));
      setSigningOut(false);
    }
  }

  async function transitionListing(listingId: string, action: 'submit' | 'withdraw' | 'pause' | 'resume' | 'archive') {
    setBusyListingId(listingId);
    setError('');
    try {
      await apiRequest(`/seller/listings/${listingId}/${action}`, { method: 'POST', body: JSON.stringify({}) });
      await loadAccount();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusyListingId('');
    }
  }

  async function saveStock(listing: SellerListing) {
    const quantity = Number(stockInput);
    if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > 1_000_000) {
      setError('Saisissez une quantité entière comprise entre 0 et 1 000 000.');
      return;
    }

    setBusyStockId(listing.id);
    setError('');
    try {
      const updated = await apiRequest<{ quantity: number }>(`/seller/listings/${listing.id}/stock`, {
        method: 'PATCH',
        body: JSON.stringify({ quantity }),
      });
      setWorkspace((current) => current ? {
        ...current,
        listings: current.listings.map((item) => item.id === listing.id
          ? { ...item, stockQuantity: updated.quantity }
          : item),
      } : current);
      setStockEditingId('');
      setStockInput('');
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusyStockId('');
    }
  }

  return (
    <main className="account-page">
      <header className="account-header">
        <div className="container account-header-inner">
          <Brand />
          <div className="account-header-actions">
            <NotificationBell />
            <Link className="account-review-link" href="/panier">Panier</Link>
            <Link className="account-review-link" href="/mon-espace/adresses">Adresses</Link>
            <Link className="account-review-link" href="/mon-espace/signalements">Mes signalements</Link>
            <Link className="account-review-link" href="/mon-espace/messages">Messages</Link>
            {user?.roles.some((role) => role === 'moderator' || role === 'administrator') && <Link className="account-review-link" href="/mon-espace/revision">File de révision <Icon name="arrow-up-right" /></Link>}
            <Link className="account-back" href="/"><Icon name="arrow" /> Retour à Jema</Link>
          </div>
        </div>
      </header>
      <section className="account-main container seller-dashboard">
        {loading ? <div className="account-loading"><span className="spinner" /> Chargement de votre espace…</div> : user && workspace ? (
          <>
            <div className="account-welcome-card">
              <div className="account-welcome-eyebrow"><span className="eyebrow-line" /> VOTRE ESPACE JEMA</div>
              <div className="account-welcome-content">
                <div><h1>Bonjour,<br /><em>{user.firstName}.</em></h1><p>Gérez vos annonces et suivez leur parcours sur Jema.</p></div>
                <div className="account-avatar">{user.firstName.slice(0, 1).toUpperCase()}</div>
              </div>
              <div className="account-welcome-foot"><span><Icon name="check" /> Compte vérifié</span><span>{user.email ?? user.phoneE164}</span></div>
            </div>

            {error && <div className="form-error account-error" role="alert"><span className="error-mark">!</span><span>{error}</span></div>}

            {!workspace.profile ? (
              <section className="seller-onboarding-card">
                <div className="account-next-icon"><Icon name="bag" /></div>
                <div>
                  <span>ESPACE VENDEUR</span>
                  <h2>Ouvrez votre boutique sur Jema.</h2>
                  <p>Présentez votre activité, puis préparez vos annonces. Jema vérifiera votre espace avant leur affichage public.</p>
                </div>
                <Link className="button button-primary" href="/mon-espace/vendeur">Créer mon espace vendeur <Icon name="arrow-up-right" /></Link>
              </section>
            ) : (
              <>
                <section className={`seller-verification-note seller-verification-${workspace.profile.verificationStatus}`}>
                  <Icon name="shield" />
                  <div><strong>{workspace.profile.displayName}</strong><p>{verificationMessages[workspace.profile.verificationStatus]}</p>{workspace.profile.verificationNote && <small>Dernière note de Jema : {workspace.profile.verificationNote}</small>}</div>
                  <div className="seller-verification-side">
                    <span className="seller-verification-badge">{workspace.profile.verificationStatus === 'verified' ? 'VÉRIFIÉ' : workspace.profile.verificationStatus === 'pending' ? 'EN EXAMEN' : workspace.profile.verificationStatus.toUpperCase()}</span>
                    {['rejected', 'expired'].includes(workspace.profile.verificationStatus) && <Link className="seller-verification-correct" href="/mon-espace/vendeur">Corriger la demande</Link>}
                  </div>
                </section>

                <div className="seller-dashboard-heading">
                  <div><span className="seller-section-eyebrow">VOTRE ACTIVITÉ</span><h2>Vos annonces</h2></div>
                  <Link className="button button-primary" href="/mon-espace/annonces/nouvelle"><Icon name="spark" /> Nouvelle annonce</Link>
                </div>

                <div className="seller-stat-grid">
                  <div><span>{workspace.counts.total}</span><small>Au total</small></div>
                  <div><span>{workspace.counts.published}</span><small>Publiées</small></div>
                  <div><span>{workspace.counts.pendingReview}</span><small>En révision</small></div>
                  <div><span>{workspace.counts.draft}</span><small>Brouillons</small></div>
                </div>

                {workspace.listings.length ? (
                  <div className="seller-listing-list">
                    {workspace.listings.map((listing) => (
                      <article className="seller-listing-row" key={listing.id}>
                        <div className={`seller-listing-mark seller-mark-${listing.listingType}`}><Icon name={listing.listingType === 'service' ? 'spark' : 'bag'} /></div>
                        <div className="seller-listing-copy">
                          <span>{listing.listingType === 'service' ? 'SERVICE' : 'BIEN'} · {listing.categorySlug.replaceAll('-', ' ')}</span>
                          <h3>{listing.title}</h3>
                          <p>{formatPrice(listing.price, listing.currencyCode)}{listing.priceNegotiable ? ' · Négociable' : ''}</p>
                          {listing.listingType === 'product' && listing.hasActiveVariants && (
                            <div className="seller-stock-variants">Stock par variante <small>Chaque option possède sa propre quantité.</small></div>
                          )}
                          {listing.listingType === 'product' && !listing.hasActiveVariants && (
                            <div className="seller-stock-widget">
                              {stockEditingId === listing.id ? (
                                <form className="seller-stock-editor" onSubmit={(event) => {
                                  event.preventDefault();
                                  void saveStock(listing);
                                }}>
                                  <label>
                                    <span>Quantité totale</span>
                                    <input
                                      type="number"
                                      min="0"
                                      max="1000000"
                                      step="1"
                                      required
                                      value={stockInput}
                                      onChange={(event) => setStockInput(event.target.value)}
                                      aria-label={`Quantité en stock pour ${listing.title}`}
                                    />
                                  </label>
                                  <button className="seller-stock-save" type="submit" disabled={busyStockId === listing.id}>
                                    {busyStockId === listing.id ? 'Enregistrement…' : 'Enregistrer'}
                                  </button>
                                  <button
                                    className="seller-stock-cancel"
                                    type="button"
                                    onClick={() => { setStockEditingId(''); setStockInput(''); }}
                                    disabled={busyStockId === listing.id}
                                  >Annuler</button>
                                  <small>Le stock réservé ne peut pas être retiré.</small>
                                </form>
                              ) : (
                                <div className="seller-stock-summary">
                                  <span>Stock <strong>{listing.stockQuantity === null
                                    ? 'non renseigné'
                                    : `${new Intl.NumberFormat('fr-CD').format(listing.stockQuantity)} unité(s)${listing.stockReservedQuantity ? ` · ${new Intl.NumberFormat('fr-CD').format(listing.stockReservedQuantity)} réservée(s)` : ''}`}</strong></span>
                                  <button
                                    className="seller-action-link"
                                    type="button"
                                    onClick={() => {
                                      setError('');
                                      setStockEditingId(listing.id);
                                      setStockInput(listing.stockQuantity === null ? '' : String(listing.stockQuantity));
                                    }}
                                  >Gérer le stock</button>
                                </div>
                              )}
                            </div>
                          )}
                          {listing.status === 'rejected' && listing.moderationNote && <small className="seller-listing-rejection-note">Retour de Jema : {listing.moderationNote}</small>}
                        </div>
                        <div className="seller-listing-state"><span className={`seller-status seller-status-${listing.status}`}>{statusLabels[listing.status]}</span><small>Modifiée le {new Intl.DateTimeFormat('fr-CD', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(listing.updatedAt))}</small></div>
                        <div className="seller-listing-actions">
                          {listing.listingType === 'product' && <Link className="seller-action-link" href={`/mon-espace/annonces/${listing.id}/variantes`}>Stock & variantes</Link>}
                          {['draft', 'rejected', 'paused'].includes(listing.status) && <Link className="seller-action-link" href={`/mon-espace/annonces/${listing.id}`}>Modifier</Link>}
                          {['draft', 'rejected'].includes(listing.status) && <button type="button" onClick={() => void transitionListing(listing.id, 'submit')} disabled={busyListingId === listing.id}>Envoyer à Jema</button>}
                          {listing.status === 'pending_review' && <button type="button" onClick={() => void transitionListing(listing.id, 'withdraw')} disabled={busyListingId === listing.id}>Retirer</button>}
                          {listing.status === 'published' && <button type="button" onClick={() => void transitionListing(listing.id, 'pause')} disabled={busyListingId === listing.id}>Mettre en pause</button>}
                          {listing.status === 'paused' && <button type="button" onClick={() => void transitionListing(listing.id, 'resume')} disabled={busyListingId === listing.id}>Soumettre à nouveau</button>}
                          {!['archived', 'sold_out'].includes(listing.status) && <button className="seller-action-muted" type="button" onClick={() => void transitionListing(listing.id, 'archive')} disabled={busyListingId === listing.id}>Archiver</button>}
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <section className="seller-listing-empty">
                    <span><Icon name="bag" /></span><h3>Votre première annonce commence ici.</h3>
                    <p>Ajoutez un bien ou un service, enregistrez-le en brouillon ou envoyez-le à Jema pour révision.</p>
                    <Link className="button button-quiet" href="/mon-espace/annonces/nouvelle">Créer une annonce <Icon name="arrow-up-right" /></Link>
                  </section>
                )}
              </>
            )}

            <button className="account-logout" type="button" onClick={() => void logout()} disabled={signingOut}>{signingOut ? 'Déconnexion…' : 'Se déconnecter'} <Icon name="logout" /></button>
          </>
        ) : (
          <div className="account-error-state"><h1>Votre espace n’est pas accessible.</h1><p>{error || 'Vérifiez votre connexion à Jema.'}</p><Link className="button button-primary" href="/connexion">Revenir à la connexion <Icon name="arrow" /></Link></div>
        )}
      </section>
    </main>
  );
}
