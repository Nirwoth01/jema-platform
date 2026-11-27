'use client';

import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError, apiRequest, apiUrl } from '@/lib/api';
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
  media: ListingImage[];
};
type SellerWorkspace = { profile: { id: string } | null; listings: SellerListing[] };
type ListingImage = { id: string; altText: string | null; sortOrder: number };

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
  const [media, setMedia] = useState<ListingImage[]>([]);
  const [mediaBusy, setMediaBusy] = useState(false);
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
          setMedia(existing.media ?? []);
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
    const submitForReview = Boolean(listingId) && submitter?.value === 'review';
    const manageVariantsAfterSave = Boolean(listingId) && submitter?.value === 'variants';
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
        if (manageVariantsAfterSave) {
          router.push(`/mon-espace/annonces/${listingId}/variantes`);
          return;
        }
        if (submitForReview) {
          await apiRequest(`/seller/listings/${listingId}/submit`, { method: 'POST', body: JSON.stringify({}) });
        }
      } else {
        const created = await apiRequest<SellerListing>('/seller/listings', {
          method: 'POST',
          body: JSON.stringify({ ...payload, submitForReview: false }),
        });
        router.replace(`/mon-espace/annonces/${created.id}`);
        return;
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

  async function uploadImages(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    if (!listingId || !selected.length) return;
    if (media.length + selected.length > 5) {
      setError('Choisissez au maximum cinq images au total.');
      return;
    }
    const invalid = selected.find((file) => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024);
    if (invalid) {
      setError('Formats acceptés : JPEG, PNG ou WebP, avec 5 Mo maximum par image.');
      return;
    }
    setMediaBusy(true);
    setError('');
    try {
      const added: ListingImage[] = [];
      for (const file of selected) {
        const body = new FormData();
        body.append('image', file);
        added.push(await apiRequest<ListingImage>(`/seller/listings/${listingId}/media`, { method: 'POST', body }));
      }
      setMedia((current) => [...current, ...added]);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Les images n’ont pas pu être envoyées.');
    } finally {
      setMediaBusy(false);
    }
  }

  async function removeImage(imageId: string) {
    if (!listingId) return;
    setMediaBusy(true);
    setError('');
    try {
      await apiRequest(`/seller/listings/${listingId}/media/${imageId}`, { method: 'DELETE' });
      setMedia((current) => current.filter((image) => image.id !== imageId));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Cette image n’a pas pu être supprimée.');
    } finally {
      setMediaBusy(false);
    }
  }

  async function moveImage(index: number, direction: -1 | 1) {
    if (!listingId) return;
    const reordered = [...media];
    const target = index + direction;
    if (target < 0 || target >= reordered.length) return;
    [reordered[index], reordered[target]] = [reordered[target]!, reordered[index]!];
    setMediaBusy(true);
    setError('');
    try {
      const saved = await apiRequest<ListingImage[]>(`/seller/listings/${listingId}/media/order`, {
        method: 'PATCH', body: JSON.stringify({ assetIds: reordered.map((image) => image.id) }),
      });
      setMedia(saved);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'L’ordre des images n’a pas pu être enregistré.');
    } finally {
      setMediaBusy(false);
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
            {editing && listingType === 'product' && <button className="seller-variant-manager-link" type="submit" value="variants" disabled={saving || mediaBusy}><Icon name="bag" /><span><strong>Stock et variantes</strong><small>Enregistrez ce brouillon puis gérez les options et quantités de ce bien.</small></span><Icon name="arrow-up-right" /></button>}
            <label className="seller-checkbox"><input type="checkbox" checked={priceNegotiable} onChange={(event) => setPriceNegotiable(event.target.checked)} /><span>Le prix peut être négocié</span></label>
            {editing && <section className="seller-media-section" aria-labelledby="seller-media-title">
              <div className="seller-media-heading"><div><span className="seller-form-step">02 · VISUELS</span><h2 id="seller-media-title">Photos de l’annonce</h2><p>Ajoutez jusqu’à cinq images JPEG, PNG ou WebP de 5 Mo maximum chacune.</p></div><span className="seller-media-count">{media.length}/5</span></div>
              {media.length > 0 && <div className="seller-media-grid">{media.map((image, index) => <article className="seller-media-item" key={image.id}>
                <SellerImagePreview listingId={listingId!} image={image} />
                <div className="seller-media-item-actions"><span>{index === 0 ? 'Photo principale' : `Photo ${index + 1}`}</span><div>
                  <button type="button" aria-label="Déplacer vers la gauche" onClick={() => void moveImage(index, -1)} disabled={mediaBusy || index === 0}>←</button>
                  <button type="button" aria-label="Déplacer vers la droite" onClick={() => void moveImage(index, 1)} disabled={mediaBusy || index === media.length - 1}>→</button>
                  <button type="button" aria-label="Supprimer cette photo" onClick={() => void removeImage(image.id)} disabled={mediaBusy}>Supprimer</button>
                </div></div>
              </article>)}</div>}
              <label className="seller-media-upload"><span>{mediaBusy ? 'Envoi en cours…' : 'Choisir des photos'}</span><small>La première photo sera l’image principale dans le catalogue.</small><input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={mediaBusy || media.length >= 5} onChange={(event) => void uploadImages(event)} /></label>
            </section>}
            {error && <div className="form-error" role="alert"><span className="error-mark">!</span><span>{error}</span></div>}
            <div className="seller-review-explainer"><Icon name="shield" /><p>Une annonce envoyée passe en révision et ne devient publique qu’après validation par Jema et vérification de votre espace vendeur.</p></div>
            <div className="seller-form-actions"><button className="button button-quiet" type="submit" value="draft" disabled={saving || mediaBusy || !activeCategories.length}>{saving ? 'Enregistrement…' : editing ? 'Enregistrer le brouillon' : 'Créer et ajouter des photos'}</button>{editing && <button className="button button-primary" type="submit" value="review" disabled={saving || mediaBusy || !activeCategories.length}>{saving ? 'Envoi…' : 'Envoyer à Jema'} <Icon name="arrow-up-right" /></button>}</div>
          </form>
        )}
      </section>
    </main>
  );
}

function SellerImagePreview({ listingId, image }: { listingId: string; image: ListingImage }) {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = '';
    fetch(apiUrl(`/seller/listings/${listingId}/media/${image.id}`), {
      credentials: 'include', cache: 'no-store', signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) throw new Error('Image indisponible');
      objectUrl = URL.createObjectURL(await response.blob());
      if (!controller.signal.aborted) setSrc(objectUrl);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [image.id, listingId]);
  return src ? <img className="seller-media-preview" src={src} alt={image.altText || 'Photo de l’annonce'} /> : <div className="seller-media-preview seller-media-placeholder">{failed ? 'Aperçu indisponible' : 'Chargement…'}</div>;
}
