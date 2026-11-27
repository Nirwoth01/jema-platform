'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError, apiRequest } from '@/lib/api';
import { Brand } from './Brand';
import { Icon } from './Icon';

type SellerWorkspace = {
  profile: {
    displayName: string;
    description: string | null;
    defaultCurrencyCode: 'CDF' | 'USD';
    verificationStatus: string;
    verificationNote: string | null;
  } | null;
};

export function SellerOnboardingForm() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState('');
  const [description, setDescription] = useState('');
  const [currency, setCurrency] = useState<'CDF' | 'USD'>('CDF');
  const [editing, setEditing] = useState(false);
  const [checkingProfile, setCheckingProfile] = useState(true);
  const [verificationNote, setVerificationNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest<SellerWorkspace>('/seller/me')
      .then((workspace) => {
        if (!active) return;
        const profile = workspace.profile;
        if (!profile) return;
        if (!['rejected', 'expired'].includes(profile.verificationStatus)) {
          router.replace('/mon-espace');
          return;
        }
        setEditing(true);
        setDisplayName(profile.displayName);
        setDescription(profile.description ?? '');
        setCurrency(profile.defaultCurrencyCode);
        setVerificationNote(profile.verificationNote ?? '');
      })
      .catch((requestError: unknown) => {
        if (!active) return;
        if (requestError instanceof ApiError && requestError.status === 401) {
          router.replace('/connexion');
          return;
        }
        setError(requestError instanceof Error ? requestError.message : 'Votre espace vendeur est indisponible.');
      })
      .finally(() => { if (active) setCheckingProfile(false); });
    return () => { active = false; };
  }, [router]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const payload = {
        displayName: displayName.trim(),
        description: description.trim(),
        defaultCurrencyCode: currency,
      };
      if (editing) {
        await apiRequest('/seller/me', { method: 'PATCH', body: JSON.stringify(payload) });
        await apiRequest('/seller/me/verification', { method: 'POST', body: JSON.stringify({}) });
      } else {
        await apiRequest('/seller/me', { method: 'POST', body: JSON.stringify(payload) });
      }
      router.replace('/mon-espace');
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        router.replace('/connexion');
        return;
      }
      setError(requestError instanceof Error ? requestError.message : 'La création de votre espace a échoué.');
      setLoading(false);
    }
  }

  return (
    <main className="seller-form-page">
      <header className="account-header"><div className="container account-header-inner"><Brand /><Link className="account-back" href="/mon-espace"><Icon name="arrow" /> Mon espace</Link></div></header>
      <section className="seller-form-shell container">
        <div className="seller-form-intro"><div className="eyebrow"><span className="eyebrow-line" /> {editing ? 'CORRIGER MA DEMANDE' : 'DEVENIR VENDEUR'}</div><h1>{editing ? <>Mettons votre<br /><em>boutique à jour.</em></> : <>Votre boutique<br /><em>commence ici.</em></>}</h1><p>{editing ? 'Mettez à jour les informations demandées, puis soumettez à nouveau votre espace à Jema.' : 'Présentez votre activité. Après vérification par Jema, vous pourrez publier vos annonces dans le catalogue.'}</p></div>
        {checkingProfile ? <div className="account-loading"><span className="spinner" /> Vérification de votre espace…</div> : (
          <form className="seller-form-card" onSubmit={submit}>
            <div className="seller-form-card-head"><span>01</span><div><h2>{editing ? 'Corrigez votre espace' : 'Présentez votre espace'}</h2><p>Ces informations seront visibles sur vos annonces publiques.</p></div></div>
            {editing && verificationNote && <div className="seller-review-explainer seller-returned-note"><Icon name="message" /><p>Retour de Jema : {verificationNote}</p></div>}
            <label className="seller-field"><span>Nom de la boutique ou de l’activité</span><input value={displayName} onChange={(event) => setDisplayName(event.target.value)} minLength={2} maxLength={80} required placeholder="Ex. Atelier Kivu" /></label>
            <label className="seller-field"><span>Description <small>Facultatif</small></span><textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={700} rows={4} placeholder="Que proposez-vous ? Dans quelle zone exercez-vous ?" /></label>
            <label className="seller-field"><span>Devise habituelle</span><select value={currency} onChange={(event) => setCurrency(event.target.value as 'CDF' | 'USD')}><option value="CDF">Franc congolais (CDF)</option><option value="USD">Dollar américain (USD)</option></select></label>
            {error && <div className="form-error" role="alert"><span className="error-mark">!</span><span>{error}</span></div>}
            <div className="seller-review-explainer"><Icon name="shield" /><p>{editing ? 'La correction sera renvoyée à Jema pour une nouvelle vérification. Vos annonces restent invisibles jusqu’à validation.' : 'La création envoie votre espace à Jema pour vérification. Vous pourrez préparer des annonces pendant l’examen; elles resteront invisibles jusqu’à validation.'}</p></div>
            <button className="button button-primary seller-submit" type="submit" disabled={loading}>{loading ? 'Envoi…' : editing ? 'Corriger et soumettre à nouveau' : 'Créer mon espace vendeur'} <Icon name="arrow-up-right" /></button>
          </form>
        )}
      </section>
    </main>
  );
}
