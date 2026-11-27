'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError, apiRequest } from '@/lib/api';
import { Brand } from './Brand';

type Cart = {
  id: string | null;
  currencyCode: 'CDF' | 'USD' | null;
  subtotal: string;
  itemCount: number;
  items: {
    id: string;
    listingId: string;
    variantId: string | null;
    slug: string;
    title: string;
    sellerName: string;
    variantLabel: string | null;
    quantity: number;
    price: string;
    currencyCode: 'CDF' | 'USD';
    lineTotal: string;
    availableQuantity: number | null;
    isAvailable: boolean;
    stockSufficient: boolean;
    availableReason: string | null;
  }[];
};

function formatPrice(value: string, currency: string): string {
  const [whole, fraction = ''] = value.split('.');
  const grouped = new Intl.NumberFormat('fr-CD').format(BigInt(whole || '0'));
  const decimals = fraction.replace(/0+$/, '');
  return `${grouped}${decimals ? `,${decimals}` : ''} ${currency}`;
}

export function CartExperience() {
  const router = useRouter();
  const [cart, setCart] = useState<Cart | null>(null);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyItem, setBusyItem] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<Cart>('/cart', { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        setCart(result);
        setQuantities(Object.fromEntries(result.items.map((item) => [item.id, String(item.quantity)])));
      })
      .catch((requestError: unknown) => {
        if (controller.signal.aborted) return;
        if (requestError instanceof ApiError && requestError.status === 401) {
          router.replace('/connexion');
          return;
        }
        setError(requestError instanceof Error ? requestError.message : 'Votre panier n’a pas pu être chargé.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [router]);

  function applyCart(next: Cart) {
    setCart(next);
    setQuantities(Object.fromEntries(next.items.map((item) => [item.id, String(item.quantity)])));
  }

  async function updateQuantity(itemId: string) {
    const quantity = Number(quantities[itemId]);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
      setError('La quantité doit être comprise entre 1 et 100.');
      return;
    }
    setBusyItem(itemId);
    setError('');
    try {
      applyCart(await apiRequest<Cart>(`/cart/items/${itemId}`, {
        method: 'PATCH', body: JSON.stringify({ quantity }),
      }));
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) router.replace('/connexion');
      else setError(requestError instanceof Error ? requestError.message : 'La quantité n’a pas été modifiée.');
    } finally {
      setBusyItem('');
    }
  }

  async function removeItem(itemId: string) {
    setBusyItem(itemId);
    setError('');
    try {
      applyCart(await apiRequest<Cart>(`/cart/items/${itemId}`, { method: 'DELETE' }));
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) router.replace('/connexion');
      else setError(requestError instanceof Error ? requestError.message : 'L’article n’a pas été supprimé.');
    } finally {
      setBusyItem('');
    }
  }

  return (
    <main className="cart-page">
      <header className="account-header"><div className="container account-header-inner"><Brand /><div className="account-header-actions"><Link className="account-back" href="/catalogue">Catalogue</Link><Link className="account-back" href="/mon-espace/adresses">Adresses</Link><Link className="account-back" href="/mon-espace">Mon espace</Link></div></div></header>
      <section className="cart-shell container">
        <div className="eyebrow"><span className="eyebrow-line" /> VOTRE SÉLECTION</div>
        <div className="cart-heading"><div><h1>Votre panier.</h1><p>Les prix affichés sont les prix actuels des annonces. Aucun article n’est réservé par sa présence dans le panier.</p></div><Link className="button button-quiet" href="/catalogue">Continuer vos achats</Link></div>
        {error && <div className="form-error cart-error" role="alert"><span className="error-mark">!</span><span>{error}</span></div>}
        {loading ? <div className="catalog-loading"><span className="spinner" /> Chargement du panier…</div> : cart?.items.length ? (
          <div className="cart-layout">
            <section className="cart-items" aria-label="Articles du panier">
              {cart.items.map((item) => <article className={`cart-item${!item.isAvailable || !item.stockSufficient ? ' unavailable' : ''}`} key={item.id}>
                <div className="cart-item-copy"><span>{item.sellerName}{item.variantLabel ? ` · ${item.variantLabel}` : ''}</span><h2><Link href={`/annonce/${item.slug}`}>{item.title}</Link></h2>{item.availableReason && <small className="cart-unavailable-note">{item.availableReason}</small>}<p>{formatPrice(item.price, item.currencyCode)} l’unité</p></div>
                <div className="cart-item-total">{item.isAvailable && item.stockSufficient ? formatPrice(item.lineTotal, item.currencyCode) : !item.isAvailable ? 'Indisponible' : 'Quantité à ajuster'}</div>
                <div className="cart-item-actions">
                  <label><span>Quantité</span><input type="number" min="1" max="100" value={quantities[item.id] ?? String(item.quantity)} onChange={(event) => setQuantities((current) => ({ ...current, [item.id]: event.target.value }))} disabled={!item.isAvailable || busyItem === item.id} /></label>
                  <button type="button" onClick={() => void updateQuantity(item.id)} disabled={!item.isAvailable || busyItem === item.id}>{busyItem === item.id ? '…' : 'Mettre à jour'}</button>
                  <button className="cart-remove" type="button" onClick={() => void removeItem(item.id)} disabled={busyItem === item.id}>Supprimer</button>
                </div>
              </article>)}
            </section>
            <aside className="cart-summary">
              <span>RÉCAPITULATIF</span><h2>{cart.itemCount} article{cart.itemCount === 1 ? '' : 's'}</h2>
              <div><span>Sous-total disponible</span><strong>{formatPrice(cart.subtotal, cart.currencyCode || 'CDF')}</strong></div>
              <p>Les frais, la disponibilité du stock et le total définitif seront recalculés à l’étape de commande.</p>
              <div className="cart-checkout-note">La commande sera activée lorsque les règles de commission, de stock et de livraison seront configurées.</div>
            </aside>
          </div>
        ) : !error ? (
          <section className="cart-empty"><span>J.</span><h2>Votre panier est vide.</h2><p>Parcourez les biens disponibles et ajoutez ceux qui vous intéressent.</p><Link className="button button-primary" href="/catalogue">Découvrir le catalogue</Link></section>
        ) : null}
      </section>
    </main>
  );
}
