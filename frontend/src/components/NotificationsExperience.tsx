'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError, apiRequest } from '@/lib/api';
import { Brand } from './Brand';
import { NotificationBell } from './NotificationBell';

type NotificationItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  payload: Record<string, unknown>;
  status: 'sent' | 'read';
  createdAt: string;
  readAt: string | null;
};

type NotificationResponse = { items: NotificationItem[]; unreadCount: number };
type NotificationPreference = { type: string; title: string; description: string; isEnabled: boolean };

function targetFor(notification: NotificationItem): string {
  const payload = notification.payload ?? {};
  if (notification.type === 'new_message' && typeof payload.conversationId === 'string') {
    return `/mon-espace/messages/${encodeURIComponent(payload.conversationId)}`;
  }
  if (notification.type === 'listing_review') {
    if (payload.status === 'published' && typeof payload.listingSlug === 'string') {
      return `/annonce/${encodeURIComponent(payload.listingSlug)}`;
    }
    if (typeof payload.listingId === 'string') return `/mon-espace/annonces/${encodeURIComponent(payload.listingId)}`;
  }
  if (notification.type === 'seller_review') return '/mon-espace/vendeur';
  if (notification.type === 'report_update') return '/mon-espace/signalements';
  return '/mon-espace';
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('fr-CD', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

export function NotificationsExperience() {
  const router = useRouter();
  const [result, setResult] = useState<NotificationResponse>({ items: [], unreadCount: 0 });
  const [preferences, setPreferences] = useState<NotificationPreference[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [busyPreference, setBusyPreference] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [notifications, notificationPreferences] = await Promise.all([
        apiRequest<NotificationResponse>('/notifications'),
        apiRequest<NotificationPreference[]>('/notifications/preferences'),
      ]);
      setResult(notifications);
      setPreferences(notificationPreferences);
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        router.replace('/connexion');
        return;
      }
      setError(requestError instanceof Error ? requestError.message : 'Les notifications sont momentanément inaccessibles.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  async function openNotification(notification: NotificationItem) {
    const destination = targetFor(notification);
    if (notification.status !== 'read') {
      setResult((current) => ({
        ...current,
        unreadCount: Math.max(0, current.unreadCount - 1),
        items: current.items.map((item) => item.id === notification.id ? { ...item, status: 'read', readAt: new Date().toISOString() } : item),
      }));
      try {
        await apiRequest(`/notifications/${notification.id}/read`, { method: 'PATCH' });
      } catch {
        await load();
      }
    }
    router.push(destination);
  }

  async function markAllRead() {
    if (!result.unreadCount || busy) return;
    setBusy(true);
    setError('');
    try {
      await apiRequest('/notifications/read-all', { method: 'POST' });
      setResult((current) => ({
        ...current,
        unreadCount: 0,
        items: current.items.map((item) => ({ ...item, status: 'read', readAt: item.readAt ?? new Date().toISOString() })),
      }));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Les notifications n’ont pas pu être mises à jour.');
    } finally {
      setBusy(false);
    }
  }

  async function changePreference(preference: NotificationPreference, isEnabled: boolean) {
    if (busyPreference) return;
    setBusyPreference(preference.type);
    setError('');
    setPreferences((current) => current.map((item) => item.type === preference.type ? { ...item, isEnabled } : item));
    try {
      await apiRequest('/notifications/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ notificationType: preference.type, isEnabled }),
      });
    } catch (requestError) {
      setPreferences((current) => current.map((item) => item.type === preference.type ? { ...item, isEnabled: preference.isEnabled } : item));
      setError(requestError instanceof Error ? requestError.message : 'Cette préférence n’a pas pu être enregistrée.');
    } finally {
      setBusyPreference('');
    }
  }

  return (
    <main className="account-page notifications-page">
      <header className="account-header">
        <div className="container account-header-inner">
          <Brand />
          <div className="account-header-actions">
            <NotificationBell />
            <Link className="account-back" href="/mon-espace/messages">Messages</Link>
            <Link className="account-back" href="/mon-espace">Mon espace</Link>
          </div>
        </div>
      </header>
      <section className="container notifications-shell">
        <div className="notifications-heading">
          <div><span className="seller-section-eyebrow">VOTRE ESPACE JEMA</span><h1>Notifications</h1><p>Retrouvez vos nouveaux messages et les décisions concernant votre boutique.</p></div>
          <button className="notifications-read-all" type="button" onClick={() => void markAllRead()} disabled={!result.unreadCount || busy}>
            {busy ? 'Mise à jour…' : 'Tout marquer comme lu'}
          </button>
        </div>
        {error && <div className="form-error account-error" role="alert"><span className="error-mark">!</span><span>{error}</span></div>}
        <section className="notifications-preferences" aria-label="Préférences de notifications dans l’application">
          <div className="notifications-preferences-heading"><div><span>PERSONNALISER</span><h2>Vos préférences</h2></div><small>Notifications dans l’application</small></div>
          {preferences.map((preference) => (
            <label className="notifications-pref-row" key={preference.type}>
              <span><strong>{preference.title}</strong><small>{preference.description}</small></span>
              <input
                type="checkbox"
                checked={preference.isEnabled}
                disabled={loading || busyPreference !== ''}
                onChange={(event) => void changePreference(preference, event.target.checked)}
                aria-label={`Activer les notifications : ${preference.title}`}
              />
            </label>
          ))}
        </section>
        <section className="notifications-list" aria-label="Liste des notifications" aria-busy={loading}>
          {loading ? <div className="account-loading"><span className="spinner" /> Chargement de vos notifications…</div> : result.items.length ? result.items.map((notification) => (
            <article className={`notification-item${notification.status === 'read' ? ' is-read' : ' is-unread'}`} key={notification.id}>
              <span className="notification-item-icon" aria-hidden="true">
                {notification.type === 'new_message' ? '✉' : notification.type === 'seller_review' ? '✓' : '↗'}
              </span>
              <div className="notification-item-copy">
                <div className="notification-item-title"><h2>{notification.title}</h2>{notification.status !== 'read' && <span>Nouvelle</span>}</div>
                <p>{notification.body}</p>
                <time dateTime={notification.createdAt}>{formatDate(notification.createdAt)}</time>
              </div>
              <button type="button" className="notification-open" onClick={() => void openNotification(notification)} aria-label={`Ouvrir : ${notification.title}`}>
                <span>Ouvrir</span><span aria-hidden="true">↗</span>
              </button>
            </article>
          )) : <div className="notifications-empty"><span>✓</span><h2>Vous êtes à jour.</h2><p>Vos nouveaux messages et les mises à jour de vos annonces apparaîtront ici.</p><Link className="button button-quiet" href="/mon-espace">Retour à mon espace</Link></div>}
        </section>
      </section>
    </main>
  );
}
