'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError, apiRequest } from '@/lib/api';
import { Brand } from './Brand';
import { Icon } from './Icon';

type CatalogCategory = { id: string; slug: string; name: string; kind: 'product' | 'service' | 'both' };
type SellerListing = {
  id: string;
  categorySlug: string;
  title: string;
  description: string | null;
  listingType: 'product' | 'service';
  price: string;
  currencyCode: 'CDF' | 'USD';
  priceNegotiable: boolean;
  conditionCode: 'new' | 'used' | 'refurbished' | null;
  serviceDurationMinutes: number | null;
  status: string;
};
type SellerWorkspace = { profile: { id: string } | null; listings: SellerListing[] };

type Props = { listingId?: string };

export function SellerListingForm({ listingId }: Props) {
  const router = useRouter();
  const editing = Boolean(listingId);
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [listingType, setListingType] = useState<'product' | 'service'>('product');
  const [categorySlug, setCategorySlug] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [currencyCode, setCurrencyCode] = useState<'CDF' | 'USD'>('CDF');
  const [conditionCode, setConditionCode] = useState<'new' | 'used' | 'refurbished'>('new');
  const [serviceDurationMinutes, setServiceDurationMinutes] = useState('');
  const [priceNegotiable, setPriceNegotiable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const activeCategories = useMemo(
    () => categories.filter((category) => category.kind === listingType || category.kind === 'both'),
    [categories, listingType],
  );

  useEffect(() => {
    let active = true;
    async function loadForm() {
      try {
        const categoryRequest = apiRequest<CatalogCategory[]>('/catalog/categories?language=fr');
        if (listingId) {
          const [categoryList, workspace] = await Promise.all([
            categoryRequest,
            apiRequest<SellerWorkspace>('/seller/me'),
          ]);
          if (!workspace.profile) {
            router.replace('/mon-espace/vendeur');
            return;
          }
          const existing = workspace.listings.find((item) => item.id === listingId);
          if (!existing) throw new Error('Annonce introuvable dans votre espace vendeur.');
          if (!['draft', 'rejected', 'paused'].includes(existing.status)) {
            throw new Error('Cette annonce ne peut pas être modifiée pendant sa révision ou après publication.');
          }
          if (!active) return;
          setCategories(categoryList);
          setListingType(existing.listingType);
          setCategorySlug(existing.categorySlug);
          setTitle(existing.title);
          setDescription(existing.description ?? '');
          setPrice(existing.price);
          setCurrencyCode(existing.currencyCode);
          setConditionCode(existing.conditionCode ?? 'new');
          setServiceDurationMinutes(existing.serviceDurationMinutes ? String(existing.serviceDurationMinutes) : '');
          setPriceNegotiable(existing.priceNegotiable);
        } else {
          const [categoryList, workspace] = await Promise.all([
            categoryRequest,
            apiRequest<SellerWorkspace>('/seller/me'),
          ]);
          if (!workspace.profile) {
            router.replace('/mon-espace/vendeur');
            return;
          }
          if (!active) return;
          setCategories(categoryList);
          const firstCategory = categoryList.find((category) => category.kind === 'product' || category.kind === 'both');
          if (firstCategory) setCategorySlug(firstCategory.slug);
        }
      } catch (requestError) {
        if (!active) return;
        if (requestError instanceof ApiError && requestError.status === 401) {
          router.replace('/connexion');
          return;
        }
        setError(requestError instanceof Error ? requestError.message : 'Le formulaire n’a pas pu être chargé.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadForm();
    return () => { active = false; };
  }, [listingId, router]);

  useEffect(() => {
    if (!activeCategories.some((category) => category.slug === categorySlug)) {
      setCategorySlug(activeCategories[0]?.slug ?? '');
    }
  }, [activeCategories, categorySlug]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const submitForReview = submitter?.value === 'review';
    setSaving(true);
    setError('');
    const payload = {
      title: title.trim(),
      description: description.trim(),
      categorySlug,
      listingType,
      price: price.trim(),
      currencyCode,
      priceNegotiable,
      ...(listingType === 'product' ? { conditionCode } : {}),
      ...(listingType === 'service' && serviceDurationMinutes.trim()
        ? { serviceDurationMinutes: Number(serviceDurationMinutes) }
        : {}),
    };

    try {
      if (listingId) {
        await apiRequest(`/seller/listings/${listingId}`, { method: 'PATCH', body: JSON.stringify(payload) });
        if (submitForReview) {
          await apiRequest(`/seller/listings/${listingId}/submit`, { method: 'POST', body: JSON.stringify({}) });
        }
      } else {
        await apiRequest('/seller/listings', {
          method: 'POST',
          body: JSON.stringify({ ...payload, submitForReview }),
        });
      }
      router.replace('/mon-espace');
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        router.replace('/connexion');
        return;
      }
      setError(requestError instanceof Error ? requestError.message : 'L’annonce n’a pas pu être enregistrée.');
      setSaving(false);
    }
  }

  return (
    <main className="seller-form-page">
      <header className="account-header"><div className="container account-header-inner"><Brand /><Link className="account-back" href="/mon-espace"><Icon name="arrow" /> Mon espace vendeur</Link></div></header>
      <section className="seller-listing-form-shell container">
        <div className="seller-listing-form-heading"><div className="eyebrow"><span className="eyebrow-line" /> {editing ? 'MODIFIER UNE ANNONCE' : 'NOUVELLE ANNONCE'}</div><h1>{editing ? 'Reprenez votre annonce.' : 'Qu’allez-vous proposer ?'}</h1><p>Décrivez clairement votre bien ou votre service. Jema garde votre annonce en brouillon tant que vous ne l’envoyez pas en révision.</p></div>
        {loading ? <div className="account-loading"><span className="spinner" /> Préparation du formulaire…</div> : (
          <form className="seller-form-card seller-listing-form" onSubmit={submit}>
            <div className="seller-form-card-head"><span>01</span><div><h2>Votre annonce</h2><p>Commencez par préciser ce que vous proposez.</p></div></div>
            <div className="seller-field"><span>Vous proposez</span><div className="seller-type-switch"><button type="button" className={listingType === 'product' ? 'active' : ''} onClick={() => setListingType('product')}><Icon name="bag" /> Un bien</button><button type="button" className={listingType === 'service' ? 'active' : ''} onClick={() => setListingType('service')}><Icon name="spark" /> Un service</button></div></div>
            <label className="seller-field"><span>Catégorie</span><select value={categorySlug} onChange={(event) => setCategorySlug(event.target.value)} required disabled={!activeCategories.length}><option value="">Choisir une catégorie</option>{activeCategories.map((category) => <option key={category.id} value={category.slug}>{category.name}</option>)}</select>{!categories.length && <small className="seller-field-help">Les catégories ne sont pas encore chargées. Exécutez la migration database/002_catalog_categories.sql.</small>}</label>
            <label className="seller-field"><span>Titre</span><input value={title} onChange={(event) => setTitle(event.target.value)} minLength={4} maxLength={120} required placeholder={listingType === 'product' ? 'Ex. Sac artisanal en raphia' : 'Ex. Réparation de téléphones à Gombe'} /></label>
            <label className="seller-field"><span>Description</span><textarea value={description} onChange={(event) => setDescription(event.target.value)} minLength={20} maxLength={4000} rows={5} required placeholder="Décrivez les caractéristiques, les conditions ou le déroulement du service…" /><small className="seller-field-help">20 caractères minimum · {description.length}/4 000</small></label>
            <div className="seller-field-grid">
              <label className="seller-field"><span>Prix</span><input type="number" value={price} onChange={(event) => setPrice(event.target.value)} min="0.01" step={currencyCode === 'CDF' ? '1' : '0.01'} required placeholder="0" /></label>
              <label className="seller-field"><span>Devise</span><select value={currencyCode} onChange={(event) => setCurrencyCode(event.target.value as 'CDF' | 'USD')}><option value="CDF">CDF</option><option value="USD">USD</option></select></label>
            </div>
            {listingType === 'product' ? (
              <label className="seller-field"><span>État du bien</span><select value={conditionCode} onChange={(event) => setConditionCode(event.target.value as 'new' | 'used' | 'refurbished')}><option value="new">Neuf</option><option value="used">Usagé</option><option value="refurbished">Reconditionné</option></select></label>
            ) : (
              <label className="seller-field"><span>Durée indicative <small>Facultatif</small></span><div className="seller-duration-input"><input type="number" value={serviceDurationMinutes} onChange={(event) => setServiceDurationMinutes(event.target.value)} min="15" max="1440" step="15" placeholder="60" /><span>minutes</span></div></label>
            )}
            <label className="seller-checkbox"><input type="checkbox" checked={priceNegotiable} onChange={(event) => setPriceNegotiable(event.target.checked)} /><span>Le prix peut être négocié</span></label>
            {error && <div className="form-error" role="alert"><span className="error-mark">!</span><span>{error}</span></div>}
            <div className="seller-review-explainer"><Icon name="shield" /><p>Une annonce envoyée passe en révision et ne devient publique qu’après validation par Jema et vérification de votre espace vendeur.</p></div>
            <div className="seller-form-actions"><button className="button button-quiet" type="submit" value="draft" disabled={saving || !activeCategories.length}>{saving ? 'Enregistrement…' : 'Enregistrer le brouillon'}</button><button className="button button-primary" type="submit" value="review" disabled={saving || !activeCategories.length}>{saving ? 'Envoi…' : 'Envoyer à Jema'} <Icon name="arrow-up-right" /></button></div>
          </form>
        )}
      </section>
    </main>
  );
}
