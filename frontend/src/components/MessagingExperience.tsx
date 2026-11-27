'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError, apiRequest } from '@/lib/api';
import { Brand } from './Brand';
import { NotificationBell } from './NotificationBell';

type ConversationSummary = {
  id: string;
  otherUserId: string;
  otherName: string;
  lastMessage: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
};

type ConversationDetails = {
  id: string;
  otherUserId: string;
  otherName: string;
  messages: { id: string; senderUserId: string; body: string; sentAt: string }[];
};

type Props = { conversationId?: string };

function displayDate(value: string | null): string {
  if (!value) return '';
  return new Intl.DateTimeFormat('fr-CD', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
}

export function MessagingExperience({ conversationId }: Props) {
  const router = useRouter();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversation, setActiveConversation] = useState<ConversationDetails | null>(null);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const messagesEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    if (!conversationId) setActiveConversation(null);
    apiRequest<ConversationSummary[]>('/messaging/conversations', { signal: controller.signal })
      .then(async (result) => {
        if (controller.signal.aborted) return;
        setConversations(result);
        if (conversationId) {
          const details = await apiRequest<ConversationDetails>(`/messaging/conversations/${conversationId}`, { signal: controller.signal });
          if (!controller.signal.aborted) setActiveConversation(details);
        } else {
          setActiveConversation(null);
        }
      })
      .catch((requestError: unknown) => {
        if (controller.signal.aborted) return;
        if (requestError instanceof ApiError && requestError.status === 401) {
          router.replace('/connexion');
          return;
        }
        setError(requestError instanceof Error ? requestError.message : 'La messagerie est momentanément inaccessible.');
        setActiveConversation(null);
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [conversationId, reloadKey, router]);

  useEffect(() => { messagesEnd.current?.scrollIntoView({ behavior: 'smooth' }); }, [activeConversation?.messages.length]);

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!conversationId || !draft.trim()) return;
    setSending(true);
    setError('');
    try {
      await apiRequest(`/messaging/conversations/${conversationId}/messages`, {
        method: 'POST', body: JSON.stringify({ body: draft.trim() }),
      });
      setDraft('');
      setReloadKey((value) => value + 1);
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        router.replace('/connexion');
        return;
      }
      setError(requestError instanceof Error ? requestError.message : 'Le message n’a pas pu être envoyé.');
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="messaging-page">
      <header className="account-header"><div className="container account-header-inner"><Brand /><div className="account-header-actions"><NotificationBell /><Link className="account-back" href="/mon-espace">Mon espace vendeur</Link><Link className="account-back" href="/catalogue">Catalogue</Link></div></div></header>
      <section className="messaging-shell container">
        <div className="messaging-heading"><div className="eyebrow"><span className="eyebrow-line" /> ÉCHANGES SUR JEMA</div><h1>Vos messages.</h1><p>Échangez avec les vendeurs au sujet de leurs annonces. Gardez les paiements et informations sensibles hors des messages.</p></div>
        {error && <div className="form-error messaging-error" role="alert"><span className="error-mark">!</span><span>{error}</span></div>}
        <section className="messaging-panel" aria-label="Messagerie Jema">
          <aside className="messaging-sidebar">
            <div className="messaging-sidebar-heading"><div><span>BOÎTE DE RÉCEPTION</span><strong>{conversations.length} échange{conversations.length === 1 ? '' : 's'}</strong></div><button type="button" onClick={() => setReloadKey((value) => value + 1)} disabled={loading}>Actualiser</button></div>
            {loading && !conversations.length ? <div className="messaging-sidebar-empty">Chargement…</div> : conversations.length ? conversations.map((conversation) => (
              <Link className={`messaging-thread-link${conversationId === conversation.id ? ' active' : ''}`} href={`/mon-espace/messages/${conversation.id}`} key={conversation.id}>
                <span className="messaging-avatar">{conversation.otherName.slice(0, 1).toUpperCase()}</span>
                <span className="messaging-thread-copy"><strong>{conversation.otherName}</strong><small>{conversation.lastMessage || 'La conversation a commencé.'}</small></span>
                <span className="messaging-thread-meta">{conversation.lastMessageAt && <time>{displayDate(conversation.lastMessageAt)}</time>}{conversation.unreadCount > 0 && <b>{conversation.unreadCount}</b>}</span>
              </Link>
            )) : <div className="messaging-sidebar-empty">Vos échanges avec les vendeurs apparaîtront ici.</div>}
          </aside>
          <div className="messaging-main">
            {loading && conversationId ? <div className="messaging-empty"><span className="spinner" /> Chargement de la conversation…</div> : activeConversation ? (
              <>
                <header className="messaging-conversation-heading"><span className="messaging-avatar">{activeConversation.otherName.slice(0, 1).toUpperCase()}</span><div><span>CONVERSATION DIRECTE</span><strong>{activeConversation.otherName}</strong></div></header>
                <div className="messaging-message-list">
                  {activeConversation.messages.map((message) => <article className={`messaging-message${message.senderUserId === activeConversation.otherUserId ? ' incoming' : ' outgoing'}`} key={message.id}>
                    <p>{message.body}</p><time>{displayDate(message.sentAt)}</time>
                  </article>)}
                  {!activeConversation.messages.length && <p className="messaging-empty-inline">Aucun message dans cet échange.</p>}
                  <div ref={messagesEnd} />
                </div>
                <form className="messaging-composer" onSubmit={(event) => void sendMessage(event)}>
                  <label className="sr-only" htmlFor="message-body">Votre message</label>
                  <textarea id="message-body" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={4000} rows={3} required placeholder="Écrivez votre message…" />
                  <div><small>{draft.length}/4 000 · Les échanges écrits ne modifient pas le prix de l’annonce.</small><button className="button button-primary" type="submit" disabled={sending || !draft.trim()}>{sending ? 'Envoi…' : 'Envoyer'}</button></div>
                </form>
              </>
            ) : <div className="messaging-empty"><span>✉</span><h2>{conversationId ? 'Conversation indisponible.' : 'Choisissez un échange.'}</h2><p>{conversationId ? 'Cet échange a été fermé ou ne vous appartient pas.' : 'Pour écrire à un vendeur, ouvrez une annonce publiée puis envoyez votre premier message.'}</p><Link className="button button-quiet" href="/catalogue">Parcourir le catalogue</Link></div>}
          </div>
        </section>
      </section>
    </main>
  );
}
