'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiRequest, ApiError, type JemaUser } from '@/lib/api';
import { Brand } from '@/components/Brand';
import { Icon } from '@/components/Icon';

export default function AccountPage() {
  const router = useRouter();
  const [user, setUser] = useState<JemaUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest<JemaUser>('/users/me')
      .then((currentUser) => { if (active) setUser(currentUser); })
      .catch((requestError: unknown) => {
        if (!active) return;
        if (requestError instanceof ApiError && requestError.status === 401) {
          router.replace('/connexion');
          return;
        }
        setError(requestError instanceof Error ? requestError.message : 'Votre espace est momentanément indisponible.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [router]);

  async function logout() {
    setSigningOut(true);
    try {
      await apiRequest('/auth/logout', { method: 'POST', body: JSON.stringify({}) });
      router.replace('/');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'La déconnexion a échoué.');
      setSigningOut(false);
    }
  }

  return (
    <main className="account-page">
      <header className="account-header"><div className="container account-header-inner"><Brand /><Link className="account-back" href="/"><Icon name="arrow" /> Retour à Jema</Link></div></header>
      <section className="account-main container">
        {loading ? <div className="account-loading"><span className="spinner" /> Chargement de votre espace…</div> : user ? (
          <>
            <div className="account-welcome-card">
              <div className="account-welcome-eyebrow"><span className="eyebrow-line" /> VOTRE ESPACE JEMA</div>
              <div className="account-welcome-content"><div><h1>Bienvenue,<br /><em>{user.firstName}.</em></h1><p>Votre compte est prêt. La suite de Jema se construit avec vous.</p></div><div className="account-avatar">{user.firstName.slice(0, 1).toUpperCase()}</div></div>
              <div className="account-welcome-foot"><span><Icon name="check" /> Compte vérifié</span><span>{user.email ?? user.phoneE164}</span></div>
            </div>
            {error && <div className="form-error account-error" role="alert"><span className="error-mark">!</span><span>{error}</span></div>}
            <div className="account-next-card"><div className="account-next-icon"><Icon name="spark" /></div><div><span>PROCHAINE ÉTAPE</span><h2>Votre place prend forme.</h2><p>Le catalogue, les annonces et les conversations arrivent dans les prochaines étapes du développement.</p></div><Link className="button button-primary" href="/">Retour à l’accueil <Icon name="arrow-up-right" /></Link></div>
            <button className="account-logout" type="button" onClick={logout} disabled={signingOut}>{signingOut ? 'Déconnexion…' : 'Se déconnecter'} <Icon name="logout" /></button>
          </>
        ) : <div className="account-error-state"><h1>Votre espace n’est pas accessible.</h1><p>{error || 'Vérifiez votre connexion à Jema.'}</p><Link className="button button-primary" href="/connexion">Revenir à la connexion <Icon name="arrow" /></Link></div>}
      </section>
    </main>
  );
}
