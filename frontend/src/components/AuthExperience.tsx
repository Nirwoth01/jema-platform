'use client';

import { FormEvent, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiRequest, type JemaUser } from '@/lib/api';
import { Brand } from './Brand';
import { Icon } from './Icon';

type AuthMode = 'login' | 'register';
type Screen = AuthMode | 'verify' | 'forgot' | 'reset';
type Channel = 'email' | 'sms';

type AuthExperienceProps = { initialMode: AuthMode };

function messageFor(error: unknown): string {
  return error instanceof Error ? error.message : 'Une erreur est survenue. Réessayez.';
}

export function AuthExperience({ initialMode }: AuthExperienceProps) {
  const router = useRouter();
  const [screen, setScreen] = useState<Screen>(initialMode);
  const [channel, setChannel] = useState<Channel>('email');
  const [identifier, setIdentifier] = useState('');
  const [phone, setPhone] = useState('+243');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [developmentCode, setDevelopmentCode] = useState('');
  const [developmentToken, setDevelopmentToken] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const currentIdentifier = channel === 'email' ? identifier.trim() : phone.trim();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);

    try {
      if (screen === 'login') {
        await apiRequest<{ user: JemaUser }>('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ identifier: identifier.trim(), password }),
        });
        router.replace('/mon-espace');
        return;
      }

      if (screen === 'register') {
        const payload = {
          firstName: firstName.trim(),
          ...(lastName.trim() ? { lastName: lastName.trim() } : {}),
          ...(channel === 'email' ? { email: identifier.trim().toLowerCase() } : { phoneE164: phone.trim() }),
          password,
          preferredLanguageCode: 'fr',
          verificationChannel: channel,
        };
        const result = await apiRequest<{ developmentCode?: string }>('/auth/register', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setDevelopmentCode(result.developmentCode ?? '');
        setVerificationCode(result.developmentCode ?? '');
        setScreen('verify');
        setNotice('Votre compte est créé. Vérifiez votre adresse ou votre numéro pour l’activer.');
        return;
      }

      if (screen === 'verify') {
        await apiRequest<{ user: JemaUser }>('/auth/verify', {
          method: 'POST',
          body: JSON.stringify({ identifier: currentIdentifier, code: verificationCode.trim() }),
        });
        router.replace('/mon-espace');
        return;
      }

      if (screen === 'forgot') {
        const result = await apiRequest<{ message: string; developmentToken?: string }>('/auth/password/forgot', {
          method: 'POST',
          body: JSON.stringify({ identifier: identifier.trim() }),
        });
        setDevelopmentToken(result.developmentToken ?? '');
        setResetToken(result.developmentToken ?? '');
        setScreen('reset');
        setNotice(result.message);
        return;
      }

      if (screen === 'reset') {
        await apiRequest('/auth/password/reset', {
          method: 'POST',
          body: JSON.stringify({ identifier: identifier.trim(), token: resetToken.trim(), newPassword }),
        });
        setPassword('');
        setNewPassword('');
        setResetToken('');
        setDevelopmentToken('');
        setScreen('login');
        setNotice('Votre mot de passe a été modifié. Vous pouvez vous connecter.');
      }
    } catch (requestError) {
      setError(messageFor(requestError));
    } finally {
      setLoading(false);
    }
  }

  async function resendCode() {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const result = await apiRequest<{ message: string; developmentCode?: string }>('/auth/verification/resend', {
        method: 'POST',
        body: JSON.stringify({ identifier: currentIdentifier }),
      });
      setDevelopmentCode(result.developmentCode ?? '');
      if (result.developmentCode) setVerificationCode(result.developmentCode);
      setNotice(result.message);
    } catch (requestError) {
      setError(messageFor(requestError));
    } finally {
      setLoading(false);
    }
  }

  const titles: Record<Screen, { eyebrow: string; title: string; detail: string }> = {
    login: { eyebrow: 'HEUREUX DE VOUS REVOIR', title: 'On reprend ?', detail: 'Connectez-vous pour retrouver votre espace Jema.' },
    register: { eyebrow: 'BIENVENUE DANS LE MOUVEMENT', title: 'Votre place est ici.', detail: 'Créez votre compte et entrez dans la conversation.' },
    verify: { eyebrow: 'DERNIÈRE PETITE ÉTAPE', title: 'C’est bien vous ?', detail: `Saisissez le code à 6 chiffres envoyé à ${currentIdentifier || 'votre contact'}.` },
    forgot: { eyebrow: 'ON VA VOUS AIDER', title: 'Un mot de passe neuf ?', detail: 'Indiquez l’adresse ou le numéro lié à votre compte.' },
    reset: { eyebrow: 'ON Y EST PRESQUE', title: 'Choisissez un nouveau mot de passe.', detail: 'Prenez une phrase secrète longue, facile à retenir.' },
  };

  const details = titles[screen];

  return (
    <main className="auth-page">
      <div className="auth-topbar"><Brand /><Link href="/" className="auth-back-link"><span>Retour à Jema</span><Icon name="arrow-up-right" /></Link></div>
      <div className="auth-layout">
        <section className="auth-form-panel" aria-labelledby="auth-title">
          <div className="auth-form-content">
            <div className="auth-eyebrow"><span className="eyebrow-line" /> {details.eyebrow}</div>
            <h1 id="auth-title">{details.title}</h1>
            <p className="auth-intro">{details.detail}</p>

            {notice && <div className="form-notice" role="status"><Icon name="check" /><span>{notice}</span></div>}
            {error && <div className="form-error" role="alert"><span className="error-mark">!</span><span>{error}</span></div>}

            {developmentCode && screen === 'verify' && (
              <div className="dev-code-note"><span>Code de test — développement local</span><strong>{developmentCode}</strong></div>
            )}
            {developmentToken && screen === 'reset' && (
              <div className="dev-code-note"><span>Jeton de test — développement local</span><strong className="token-text">{developmentToken}</strong></div>
            )}

            <form className="auth-form" onSubmit={submit}>
              {screen === 'register' && (
                <>
                  <div className="name-fields">
                    <label className="field"><span>Prénom</span><input autoComplete="given-name" required maxLength={80} value={firstName} onChange={(event) => setFirstName(event.target.value)} placeholder="Ex. Amina" /></label>
                    <label className="field"><span>Nom <i>facultatif</i></span><input autoComplete="family-name" maxLength={80} value={lastName} onChange={(event) => setLastName(event.target.value)} placeholder="Ex. Kalala" /></label>
                  </div>
                  <fieldset className="contact-choice">
                    <legend>Où pouvons-nous vous joindre ?</legend>
                    <div className="choice-tabs">
                      <button type="button" className={channel === 'email' ? 'choice-tab active' : 'choice-tab'} aria-pressed={channel === 'email'} onClick={() => setChannel('email')}><Icon name="mail" /> E-mail</button>
                      <button type="button" className={channel === 'sms' ? 'choice-tab active' : 'choice-tab'} aria-pressed={channel === 'sms'} onClick={() => setChannel('sms')}><Icon name="phone" /> Téléphone</button>
                    </div>
                  </fieldset>
                  {channel === 'email' ? (
                    <label className="field"><span>Adresse e-mail</span><span className="input-wrap"><Icon name="mail" /><input autoComplete="email" type="email" required maxLength={254} value={identifier} onChange={(event) => setIdentifier(event.target.value)} placeholder="vous@exemple.cd" /></span></label>
                  ) : (
                    <label className="field"><span>Numéro de téléphone</span><span className="input-wrap"><Icon name="phone" /><input autoComplete="tel" type="tel" required minLength={9} maxLength={16} pattern="\+[1-9][0-9]{7,14}" value={phone} onChange={(event) => setPhone(event.target.value.replace(/\s/g, ''))} placeholder="+243 812 345 678" /><small>Format international, par exemple +243…</small></span></label>
                  )}
                </>
              )}

              {screen === 'login' && (
                <label className="field"><span>E-mail ou téléphone</span><span className="input-wrap"><Icon name="user" /><input autoComplete="username" required minLength={3} maxLength={254} value={identifier} onChange={(event) => setIdentifier(event.target.value)} placeholder="vous@exemple.cd ou +243…" /></span></label>
              )}

              {screen === 'forgot' && (
                <label className="field"><span>E-mail ou téléphone</span><span className="input-wrap"><Icon name="user" /><input autoComplete="username" required minLength={3} maxLength={254} value={identifier} onChange={(event) => setIdentifier(event.target.value)} placeholder="vous@exemple.cd ou +243…" /></span></label>
              )}

              {screen === 'verify' && (
                <label className="field"><span>Code de vérification</span><input className="verification-input" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} required value={verificationCode} onChange={(event) => setVerificationCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" /></label>
              )}

              {screen === 'reset' && (
                <>
                  <label className="field"><span>E-mail ou téléphone</span><input autoComplete="username" required minLength={3} maxLength={254} value={identifier} onChange={(event) => setIdentifier(event.target.value)} placeholder="vous@exemple.cd ou +243…" /></label>
                  <label className="field"><span>Jeton de récupération</span><input required minLength={32} maxLength={128} value={resetToken} onChange={(event) => setResetToken(event.target.value)} placeholder="Collez le jeton reçu" /></label>
                  <PasswordField label="Nouveau mot de passe" value={newPassword} onChange={setNewPassword} show={showPassword} onToggle={() => setShowPassword((value) => !value)} autoComplete="new-password" />
                  <p className="field-hint">12 caractères minimum. Une phrase longue est plus sûre.</p>
                </>
              )}

              {(screen === 'login' || screen === 'register') && (
                <>
                  <PasswordField label="Mot de passe" value={password} onChange={setPassword} show={showPassword} onToggle={() => setShowPassword((value) => !value)} autoComplete={screen === 'login' ? 'current-password' : 'new-password'} />
                  {screen === 'register' && <p className="field-hint">12 caractères minimum. Une phrase longue est plus sûre.</p>}
                  {screen === 'login' && <button type="button" className="forgot-link" onClick={() => { setError(''); setNotice(''); setScreen('forgot'); }}>Mot de passe oublié ?</button>}
                </>
              )}

              <button className="button button-primary auth-submit" type="submit" disabled={loading}>
                {loading ? <><span className="spinner" /> Un instant…</> : <>{screen === 'login' ? 'Me connecter' : screen === 'register' ? 'Créer mon compte' : screen === 'verify' ? 'Vérifier mon compte' : screen === 'forgot' ? 'Recevoir les instructions' : 'Modifier le mot de passe'} <Icon name="arrow" /></>}
              </button>
            </form>

            {screen === 'verify' && <div className="auth-secondary"><span>Pas reçu de code ?</span><button type="button" onClick={resendCode} disabled={loading}>Renvoyer le code</button></div>}
            {screen === 'login' && <p className="auth-switch">Nouveau sur Jema ? <Link href="/inscription">Créer un compte</Link></p>}
            {screen === 'register' && <p className="auth-switch">Vous avez déjà un compte ? <Link href="/connexion">Se connecter</Link></p>}
            {(screen === 'verify' || screen === 'forgot' || screen === 'reset') && <button className="back-to-login" type="button" onClick={() => { setError(''); setNotice(''); setScreen('login'); }}>← Retour à la connexion</button>}

            <div className="auth-security"><Icon name="shield" /><span>Vos informations sont protégées et restent privées.</span></div>
          </div>
        </section>

        <aside className="auth-visual-panel" aria-label="Bienvenue dans la communauté Jema">
          <div className="auth-visual-top"><Image className="auth-platform-logo" src="/logo-jema-marketplace.png" alt="Jema Marketplace" width={2073} height={484} /><span className="auth-visual-index">KIN <b>·</b> CD</span></div>
          <div className="auth-market" aria-hidden="true">
            <div className="auth-market-header"><span className="auth-market-logo">J</span><span>Marché Jema</span><Icon name="search" /></div>
            <div className="auth-market-search"><Icon name="search" /><span>Que recherchez-vous aujourd’hui ?</span></div>
            <div className="auth-market-products">
              <div className="auth-market-product"><div className="auth-product-thumb auth-thumb-one"><Icon name="bag" /></div><span>Maison &amp; artisanat<small>À partir de 12 000 CDF</small></span></div>
              <div className="auth-market-product"><div className="auth-product-thumb auth-thumb-two"><Icon name="spark" /></div><span>Créations locales<small>Près de chez vous</small></span></div>
            </div>
          </div>
          <div className="auth-visual-copy"><span>BIENS · TALENTS · RENCONTRES</span><h2>Tout commence<br />par un <em>échange.</em></h2><p>Découvrez des produits près de vous, échangez directement et trouvez le bon accord.</p></div>
          <div className="auth-visual-bottom"><span>FAIT POUR LA RDC</span><span className="auth-mini-seal">J</span><span>CDF · USD</span></div>
        </aside>
      </div>
    </main>
  );
}

function PasswordField({
  label,
  value,
  onChange,
  show,
  onToggle,
  autoComplete,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  show: boolean;
  onToggle: () => void;
  autoComplete: string;
}) {
  return (
    <label className="field"><span>{label}</span><span className="input-wrap"><Icon name="lock" /><input autoComplete={autoComplete} type={show ? 'text' : 'password'} minLength={12} maxLength={128} required value={value} onChange={(event) => onChange(event.target.value)} placeholder="12 caractères minimum" /><button type="button" className="password-toggle" aria-label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} onClick={onToggle}><Icon name={show ? 'eye-off' : 'eye'} /></button></span></label>
  );
}
