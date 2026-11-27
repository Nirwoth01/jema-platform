'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError, apiRequest } from '@/lib/api';
import { Brand } from './Brand';
import { Icon } from './Icon';

type Variant = {
  id: string;
  label: string;
  isActive: boolean;
  priceOverride: string | null;
  currencyCode: 'CDF' | 'USD' | null;
  stockQuantity: number | null;
  stockReservedQuantity: number | null;
};

type VariantWorkspace = {
  listing: {
    id: string;
    title: string;
    status: string;
    currencyCode: 'CDF' | 'USD';
    price: string;
  };
  variants: Variant[];
};

type Props = { listingId: string };

function formatPrice(value: string, currency: string): string {
  const [whole, fraction = ''] = value.split('.');
  const grouped = new Intl.NumberFormat('fr-CD').format(BigInt(whole || '0'));
  const decimals = fraction.replace(/0+$/, '');
  return `${grouped}${decimals ? `,${decimals}` : ''} ${currency}`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Une erreur est survenue. Réessayez.';
}

export function SellerVariantsManager({ listingId }: Props) {
  const router = useRouter();
  const [workspace, setWorkspace] = useState<VariantWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [label, setLabel] = useState('');
  const [quantity, setQuantity] = useState('0');
  const [priceOverride, setPriceOverride] = useState('');
  const [currencyCode, setCurrencyCode] = useState<'CDF' | 'USD'>('CDF');
  const [editingVariantId, setEditingVariantId] = useState('');
  const [editingLabel, setEditingLabel] = useState('');
  const [editingPrice, setEditingPrice] = useState('');
  const [editingCurrency, setEditingCurrency] = useState<'CDF' | 'USD'>('CDF');
  const [stockEditingId, setStockEditingId] = useState('');
  const [stockInput, setStockInput] = useState('');
  const [confirmingRemovalId, setConfirmingRemovalId] = useState('');

  const loadWorkspace = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setError('');
    try {
      const result = await apiRequest<VariantWorkspace>(`/seller/listings/${listingId}/variants`);
      setWorkspace(result);
      setCurrencyCode(result.listing.currencyCode);
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        router.replace('/connexion');
        return;
      }
      setError(errorMessage(requestError));
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [listingId, router]);

  useEffect(() => { void loadWorkspace(); }, [loadWorkspace]);

  const canEditVariants = Boolean(workspace && ['draft', 'rejected', 'paused'].includes(workspace.listing.status));
  const activeVariants = workspace?.variants.filter((variant) => variant.isActive) ?? [];

  async function addVariant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspace) return;
    const initialQuantity = Number(quantity);
    if (!Number.isSafeInteger(initialQuantity) || initialQuantity < 0 || initialQuantity > 1_000_000) {
      setError('La quantité doit être un entier entre 0 et 1 000 000.');
      return;
    }
    setBusyAction('create');
    setError('');
    try {
      await apiRequest(`/seller/listings/${listingId}/variants`, {
        method: 'POST',
        body: JSON.stringify({
          label: label.trim(),
          quantity: initialQuantity,
          priceOverride: priceOverride.trim() || null,
          currencyCode: priceOverride.trim() ? currencyCode : null,
        }),
      });
      setLabel('');
      setQuantity('0');
      setPriceOverride('');
      setBusyAction('');
      await loadWorkspace(false);
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) router.replace('/connexion');
      else setError(errorMessage(requestError));
      setBusyAction('');
    }
  }

  function startEditing(variant: Variant) {
    setError('');
    setEditingVariantId(variant.id);
    setEditingLabel(variant.label);
    setEditingPrice(variant.priceOverride ?? '');
    setEditingCurrency(variant.currencyCode ?? workspace?.listing.currencyCode ?? 'CDF');
  }

  async function saveVariant(variant: Variant) {
    setBusyAction(variant.id);
    setError('');
    try {
      await apiRequest(`/seller/listings/${listingId}/variants/${variant.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          label: editingLabel.trim(),
          priceOverride: editingPrice.trim() || null,
          currencyCode: editingPrice.trim() ? editingCurrency : null,
        }),
      });
      setEditingVariantId('');
      await loadWorkspace(false);
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) router.replace('/connexion');
      else setError(errorMessage(requestError));
    } finally {
      setBusyAction('');
    }
  }

  async function saveStock(variant: Variant) {
    const nextQuantity = Number(stockInput);
    if (!Number.isSafeInteger(nextQuantity) || nextQuantity < 0 || nextQuantity > 1_000_000) {
      setError('La quantité doit être un entier entre 0 et 1 000 000.');
      return;
    }
    setBusyAction(`stock-${variant.id}`);
    setError('');
    try {
      await apiRequest(`/seller/listings/${listingId}/variants/${variant.id}/stock`, {
        method: 'PATCH',
        body: JSON.stringify({ quantity: nextQuantity }),
      });
      setStockEditingId('');
      setStockInput('');
      await loadWorkspace(false);
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) router.replace('/connexion');
      else setError(errorMessage(requestError));
    } finally {
      setBusyAction('');
    }
  }

  async function deactivateVariant(variant: Variant) {
    setBusyAction(`remove-${variant.id}`);
    setError('');
    try {
      await apiRequest(`/seller/listings/${listingId}/variants/${variant.id}`, { method: 'DELETE' });
      setConfirmingRemovalId('');
      await loadWorkspace(false);
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) router.replace('/connexion');
      else setError(errorMessage(requestError));
    } finally {
      setBusyAction('');
    }
  }

  async function pauseListing() {
    setBusyAction('pause');
    setError('');
    try {
      await apiRequest(`/seller/listings/${listingId}/pause`, { method: 'POST', body: JSON.stringify({}) });
      await loadWorkspace(false);
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) router.replace('/connexion');
      else setError(errorMessage(requestError));
    } finally {
      setBusyAction('');
    }
  }

  const statusLabel: Record<string, string> = {
    draft: 'Brouillon', rejected: 'À corriger', paused: 'En pause', published: 'Publiée',
    pending_review: 'En révision', archived: 'Archivée', sold_out: 'Épuisée',
  };

  return (
    <main className="seller-form-page">
      <header className="account-header">
        <div className="container account-header-inner"><Brand /><Link className="account-back" href="/mon-espace"><Icon name="arrow" /> Mon espace vendeur</Link></div>
      </header>
      <section className="seller-listing-form-shell container seller-variants-shell">
        <div className="seller-listing-form-heading">
          <div className="eyebrow"><span className="eyebrow-line" /> STOCK ET DÉCLINAISONS</div>
          <h1>Proposez plusieurs options.</h1>
          <p>Créez des variantes comme une taille ou une couleur, puis définissez la quantité disponible pour chacune.</p>
        </div>

        {loading ? <div className="account-loading"><span className="spinner" /> Chargement des variantes…</div> : error && !workspace ? (
          <div className="account-error-state"><h2>Cette annonce n’est pas accessible.</h2><p>{error}</p><Link className="button button-quiet" href="/mon-espace">Revenir à mon espace</Link></div>
        ) : workspace ? (
          <div className="seller-variants-content">
            <section className="seller-variants-product">
              <span>PRODUIT</span>
              <h2>{workspace.listing.title}</h2>
              <div><span>Prix de base</span><strong>{formatPrice(workspace.listing.price, workspace.listing.currencyCode)}</strong><span className={`seller-status seller-status-${workspace.listing.status}`}>{statusLabel[workspace.listing.status] ?? workspace.listing.status}</span></div>
            </section>

            {error && <div className="form-error" role="alert"><span className="error-mark">!</span><span>{error}</span></div>}

            {workspace.listing.status === 'published' && (
              <section className="seller-variants-notice">
                <Icon name="shield" />
                <div><strong>Annonce publiée</strong><p>Mettez-la en pause avant de changer les noms ou les prix. Toute modification éditoriale repassera en brouillon et devra être envoyée à Jema pour révision.</p></div>
                <button className="button button-quiet" type="button" onClick={() => void pauseListing()} disabled={busyAction === 'pause'}>{busyAction === 'pause' ? 'Mise en pause…' : 'Mettre en pause'}</button>
              </section>
            )}
            {workspace.listing.status === 'pending_review' && (
              <section className="seller-variants-notice"><Icon name="shield" /><div><strong>Révision en cours</strong><p>Retirez l’annonce de la file de révision depuis votre espace avant de modifier les variantes.</p></div><Link className="button button-quiet" href="/mon-espace">Ouvrir mon espace</Link></section>
            )}

            {canEditVariants && (
              <form className="seller-variant-create" onSubmit={(event) => void addVariant(event)}>
                <div><span className="seller-form-step">NOUVELLE VARIANTE</span><h2>Ajouter une option</h2><p>Exemples : « Rouge · Taille M », « 128 Go » ou « Pack de 3 ».</p></div>
                <div className="seller-variant-create-fields">
                  <label className="seller-field"><span>Nom de la variante</span><input value={label} onChange={(event) => setLabel(event.target.value)} minLength={2} maxLength={100} required placeholder="Ex. Bleu · Taille M" /></label>
                  <label className="seller-field"><span>Quantité initiale</span><input type="number" value={quantity} onChange={(event) => setQuantity(event.target.value)} min="0" max="1000000" step="1" required /></label>
                  <label className="seller-field"><span>Prix spécifique <small>Facultatif</small></span><input type="number" value={priceOverride} onChange={(event) => setPriceOverride(event.target.value)} min="0.01" step={currencyCode === 'CDF' ? '1' : '0.01'} placeholder={workspace.listing.price} /></label>
                  <label className="seller-field"><span>Devise du prix</span><select value={currencyCode} onChange={(event) => setCurrencyCode(event.target.value as 'CDF' | 'USD')}><option value="CDF">CDF</option><option value="USD">USD</option></select></label>
                </div>
                <small className="seller-field-help">Sans prix spécifique, la variante reprend le prix de base. Le stock initial est obligatoire.</small>
                <button className="button button-primary" type="submit" disabled={busyAction === 'create' || activeVariants.length >= 50}>{busyAction === 'create' ? 'Ajout…' : 'Ajouter la variante'} <Icon name="arrow-up-right" /></button>
              </form>
            )}

            <div className="seller-variants-list-heading"><div><span className="seller-form-step">OPTIONS DU PRODUIT</span><h2>Vos variantes</h2></div><span>{activeVariants.length}/50 actives</span></div>
            {workspace.variants.length ? (
              <div className="seller-variants-list">
                {workspace.variants.map((variant) => (
                  <article className={`seller-variant-card${variant.isActive ? '' : ' seller-variant-inactive'}`} key={variant.id}>
                    <div className="seller-variant-card-heading">
                      <div><span>{variant.isActive ? 'VARIANTE ACTIVE' : 'VARIANTE RETIRÉE'}</span><h3>{variant.label}</h3></div>
                      <strong>{variant.priceOverride
                        ? formatPrice(variant.priceOverride, variant.currencyCode ?? workspace.listing.currencyCode)
                        : `Prix de base · ${formatPrice(workspace.listing.price, workspace.listing.currencyCode)}`}</strong>
                    </div>

                    {variant.isActive && (
                      <>
                        {editingVariantId === variant.id ? (
                          <form className="seller-variant-edit" onSubmit={(event) => { event.preventDefault(); void saveVariant(variant); }}>
                            <label className="seller-field"><span>Nom</span><input value={editingLabel} onChange={(event) => setEditingLabel(event.target.value)} minLength={2} maxLength={100} required /></label>
                            <label className="seller-field"><span>Prix spécifique <small>Facultatif</small></span><input type="number" value={editingPrice} onChange={(event) => setEditingPrice(event.target.value)} min="0.01" step={editingCurrency === 'CDF' ? '1' : '0.01'} /></label>
                            <label className="seller-field"><span>Devise</span><select value={editingCurrency} onChange={(event) => setEditingCurrency(event.target.value as 'CDF' | 'USD')}><option value="CDF">CDF</option><option value="USD">USD</option></select></label>
                            <button className="button button-primary" type="submit" disabled={busyAction === variant.id}>{busyAction === variant.id ? 'Enregistrement…' : 'Enregistrer'}</button>
                            <button className="button button-quiet" type="button" onClick={() => setEditingVariantId('')}>Annuler</button>
                          </form>
                        ) : (
                          <div className="seller-variant-stock-row">
                            <span>Stock <strong>{variant.stockQuantity === null
                              ? 'non renseigné'
                              : `${new Intl.NumberFormat('fr-CD').format(variant.stockQuantity)} au total · ${new Intl.NumberFormat('fr-CD').format(variant.stockQuantity - (variant.stockReservedQuantity ?? 0))} disponible(s)`}</strong></span>
                            {stockEditingId === variant.id ? (
                              <form className="seller-variant-stock-editor" onSubmit={(event) => { event.preventDefault(); void saveStock(variant); }}>
                                <label><span>Nouvelle quantité totale</span><input type="number" min="0" max="1000000" step="1" required value={stockInput} onChange={(event) => setStockInput(event.target.value)} /></label>
                                <button type="submit" disabled={busyAction === `stock-${variant.id}`}>{busyAction === `stock-${variant.id}` ? 'Enregistrement…' : 'Enregistrer'}</button>
                                <button type="button" onClick={() => { setStockEditingId(''); setStockInput(''); }} disabled={busyAction === `stock-${variant.id}`}>Annuler</button>
                                <small>Le total ne peut pas être inférieur au stock réservé.</small>
                              </form>
                            ) : (
                              <button className="seller-action-link" type="button" onClick={() => { setError(''); setStockEditingId(variant.id); setStockInput(variant.stockQuantity === null ? '' : String(variant.stockQuantity)); }}>Modifier le stock</button>
                            )}
                          </div>
                        )}

                        {canEditVariants && editingVariantId !== variant.id && (
                          <div className="seller-variant-actions">
                            <button className="seller-action-link" type="button" onClick={() => startEditing(variant)}>Modifier la variante</button>
                            {confirmingRemovalId === variant.id ? (
                              <span><small>Retirer cette option des ventes ?</small><button type="button" onClick={() => void deactivateVariant(variant)} disabled={busyAction === `remove-${variant.id}`}>Confirmer</button><button type="button" onClick={() => setConfirmingRemovalId('')}>Garder</button></span>
                            ) : (
                              <button className="seller-variant-remove" type="button" onClick={() => setConfirmingRemovalId(variant.id)}>Retirer</button>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <section className="seller-variants-empty"><Icon name="bag" /><h3>Aucune variante pour le moment.</h3><p>Un produit simple peut garder une seule quantité globale. Ajoutez des options si les clients doivent choisir une taille, une couleur ou un format.</p></section>
            )}
          </div>
        ) : null}
      </section>
    </main>
  );
}
