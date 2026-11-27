'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError, apiRequest } from '@/lib/api';
import { Brand } from './Brand';

type Address = {
  id: string;
  label: string;
  recipientName: string;
  phoneE164: string;
  locationId: string | null;
  locationName: string | null;
  addressLine: string;
  additionalDetails: string | null;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
};

type AddressForm = {
  label: string;
  recipientName: string;
  phoneE164: string;
  addressLine: string;
  additionalDetails: string;
  isDefault: boolean;
};

const emptyForm: AddressForm = {
  label: '', recipientName: '', phoneE164: '', addressLine: '', additionalDetails: '', isDefault: false,
};

function sortAddresses(items: Address[]) {
  return [...items].sort((first, second) => Number(second.isDefault) - Number(first.isDefault));
}

export function AddressBookExperience() {
  const router = useRouter();
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [form, setForm] = useState<AddressForm>(emptyForm);
  const [editingId, setEditingId] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyAddressId, setBusyAddressId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<Address[]>('/users/me/addresses', { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setAddresses(sortAddresses(result)); })
      .catch((requestError: unknown) => {
        if (controller.signal.aborted) return;
        if (requestError instanceof ApiError && requestError.status === 401) {
          router.replace('/connexion');
          return;
        }
        setError(requestError instanceof Error ? requestError.message : 'Le carnet d’adresses est inaccessible.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [router]);

  function resetForm() {
    setForm(emptyForm);
    setEditingId('');
  }

  function editAddress(address: Address) {
    setForm({
      label: address.label,
      recipientName: address.recipientName,
      phoneE164: address.phoneE164,
      addressLine: address.addressLine,
      additionalDetails: address.additionalDetails ?? '',
      isDefault: address.isDefault,
    });
    setEditingId(address.id);
    setSuccess('');
    setError('');
    document.getElementById('address-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function saveAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const saved = await apiRequest<Address>(editingId ? `/users/me/addresses/${editingId}` : '/users/me/addresses', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify({ ...form, additionalDetails: form.additionalDetails.trim() || null }),
      });
      setAddresses((current) => sortAddresses(editingId
        ? current.map((address) => address.id === saved.id ? saved : { ...address, isDefault: saved.isDefault ? false : address.isDefault })
        : [...current.map((address) => ({ ...address, isDefault: saved.isDefault ? false : address.isDefault })), saved]));
      resetForm();
      setSuccess(editingId ? 'Votre adresse a été mise à jour.' : 'Votre adresse a été ajoutée.');
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) router.replace('/connexion');
      else setError(requestError instanceof Error ? requestError.message : 'L’adresse n’a pas pu être enregistrée.');
    } finally {
      setBusy(false);
    }
  }

  async function setDefault(address: Address) {
    setBusyAddressId(address.id);
    setError('');
    setSuccess('');
    try {
      const saved = await apiRequest<Address>(`/users/me/addresses/${address.id}`, {
        method: 'PATCH', body: JSON.stringify({ isDefault: true }),
      });
      setAddresses((current) => sortAddresses(current.map((item) => ({ ...item, isDefault: item.id === saved.id }))));
      setSuccess('Votre adresse par défaut a été modifiée.');
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) router.replace('/connexion');
      else setError(requestError instanceof Error ? requestError.message : 'L’adresse par défaut n’a pas pu être modifiée.');
    } finally {
      setBusyAddressId('');
    }
  }

  async function deleteAddress(addressId: string) {
    setBusyAddressId(addressId);
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/users/me/addresses/${addressId}`, { method: 'DELETE' });
      setAddresses((current) => {
        const removedDefault = current.some((address) => address.id === addressId && address.isDefault);
        const remaining = current.filter((address) => address.id !== addressId);
        return sortAddresses(remaining.map((address, index) => ({
          ...address,
          isDefault: removedDefault ? index === 0 : address.isDefault,
        })));
      });
      setConfirmDeleteId('');
      if (editingId === addressId) resetForm();
      setSuccess('L’adresse a été supprimée.');
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) router.replace('/connexion');
      else setError(requestError instanceof Error ? requestError.message : 'L’adresse n’a pas pu être supprimée.');
    } finally {
      setBusyAddressId('');
    }
  }

  return (
    <main className="account-page address-page">
      <header className="account-header"><div className="container account-header-inner"><Brand /><div className="account-header-actions"><Link className="account-back" href="/mon-espace">Mon espace</Link><Link className="account-back" href="/panier">Panier</Link></div></div></header>
      <section className="container address-shell">
        <div className="address-heading"><div><span className="seller-section-eyebrow">VOTRE COMPTE</span><h1>Carnet d’adresses.</h1><p>Enregistrez vos coordonnées de livraison pour les retrouver lors de vos prochains achats.</p></div><span className="address-heading-mark" aria-hidden="true">⌖</span></div>
        {error && <div className="form-error account-error" role="alert"><span className="error-mark">!</span><span>{error}</span></div>}
        {success && <div className="address-success" role="status"><span>✓</span>{success}</div>}

        <section className="address-content-grid">
          <div className="address-list-section">
            <div className="address-section-heading"><div><span>COORDONNÉES ENREGISTRÉES</span><h2>Vos adresses <small>{addresses.length}</small></h2></div></div>
            {loading ? <div className="account-loading"><span className="spinner" /> Chargement du carnet…</div> : addresses.length ? (
              <div className="address-list">
                {addresses.map((address) => <article className={`address-card${address.isDefault ? ' address-card-default' : ''}`} key={address.id}>
                  <div className="address-card-heading"><span className="address-label">{address.label}</span>{address.isDefault && <span className="address-default-badge">PAR DÉFAUT</span>}</div>
                  <strong>{address.recipientName}</strong>
                  <p>{address.phoneE164}</p>
                  {address.locationName && <p>{address.locationName}</p>}
                  <p className="address-card-line">{address.addressLine}</p>
                  {address.additionalDetails && <small>{address.additionalDetails}</small>}
                  <div className="address-card-actions">
                    {!address.isDefault && <button type="button" onClick={() => void setDefault(address)} disabled={busyAddressId !== ''}>Définir par défaut</button>}
                    <button type="button" onClick={() => editAddress(address)}>Modifier</button>
                    {confirmDeleteId === address.id ? <span className="address-delete-confirm"><button type="button" className="danger" onClick={() => void deleteAddress(address.id)} disabled={busyAddressId === address.id}>Confirmer</button><button type="button" onClick={() => setConfirmDeleteId('')}>Annuler</button></span> : <button type="button" className="danger" onClick={() => setConfirmDeleteId(address.id)}>Supprimer</button>}
                  </div>
                </article>)}
              </div>
            ) : <div className="address-empty"><span>⌖</span><h3>Aucune adresse enregistrée</h3><p>Ajoutez une adresse de livraison pour l’avoir sous la main lors de vos achats.</p></div>}
          </div>

          <form className="address-form-card" id="address-form" onSubmit={(event) => void saveAddress(event)}>
            <span className="address-form-eyebrow">{editingId ? 'MODIFIER UNE ADRESSE' : 'NOUVELLE ADRESSE'}</span>
            <h2>{editingId ? 'Mettre à jour' : 'Ajouter une adresse'}</h2>
            <p>Indiquez suffisamment de détails pour que le livreur vous trouve.</p>
            <label><span>Nom de l’adresse</span><input required maxLength={40} value={form.label} onChange={(event) => setForm((current) => ({ ...current, label: event.target.value }))} placeholder="Maison, travail…" /></label>
            <label><span>Nom du destinataire</span><input required maxLength={120} value={form.recipientName} onChange={(event) => setForm((current) => ({ ...current, recipientName: event.target.value }))} autoComplete="name" /></label>
            <label><span>Téléphone de contact</span><input required type="tel" maxLength={20} pattern="^\+[1-9]\d{1,14}$" value={form.phoneE164} onChange={(event) => setForm((current) => ({ ...current, phoneE164: event.target.value }))} placeholder="+243…" autoComplete="tel" /><small>Format international, par exemple +243…</small></label>
            <label><span>Commune, quartier, avenue et numéro</span><textarea required minLength={5} maxLength={240} rows={3} value={form.addressLine} onChange={(event) => setForm((current) => ({ ...current, addressLine: event.target.value }))} placeholder="Ex. Gombe, quartier…, avenue… n°…" autoComplete="street-address" /></label>
            <label><span>Repère ou consigne (facultatif)</span><textarea maxLength={300} rows={2} value={form.additionalDetails ?? ''} onChange={(event) => setForm((current) => ({ ...current, additionalDetails: event.target.value }))} placeholder="Bâtiment, étage, point de repère…" /></label>
            <label className="address-default-choice"><input type="checkbox" checked={form.isDefault} onChange={(event) => setForm((current) => ({ ...current, isDefault: event.target.checked }))} /><span>Utiliser comme adresse par défaut</span></label>
            <div className="address-form-actions"><button className="button button-primary" type="submit" disabled={busy}>{busy ? 'Enregistrement…' : editingId ? 'Enregistrer les changements' : 'Ajouter cette adresse'}</button>{editingId && <button className="address-cancel-edit" type="button" onClick={resetForm}>Annuler</button>}</div>
          </form>
        </section>
        <p className="address-privacy-note">Ces informations sont enregistrées dans votre compte Jema et ne sont pas affichées dans le catalogue public.</p>
      </section>
    </main>
  );
}
