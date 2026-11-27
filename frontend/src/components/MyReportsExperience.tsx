'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError, apiRequest } from '@/lib/api';
import { Brand } from './Brand';

type MyReport = {
  id: string;
  reasonCode: string;
  reasonLabel: string;
  details: string | null;
  status: 'open' | 'reviewing' | 'actioned' | 'dismissed';
  createdAt: string;
  targetTitle: string | null;
  targetSlug: string | null;
  targetStatus: string | null;
};

const statusLabels: Record<MyReport['status'], string> = {
  open: 'Reçu', reviewing: 'En cours d’examen', actioned: 'Mesure prise', dismissed: 'Clos',
};

export function MyReportsExperience() {
  const router = useRouter();
  const [reports, setReports] = useState<MyReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<MyReport[]>('/reports/mine', { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setReports(result); })
      .catch((requestError: unknown) => {
        if (controller.signal.aborted) return;
        if (requestError instanceof ApiError && requestError.status === 401) {
          router.replace('/connexion');
          return;
        }
        setError(requestError instanceof Error ? requestError.message : 'Vos signalements ne sont pas accessibles.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [router]);

  return (
    <main className="account-page my-reports-page">
      <header className="account-header"><div className="container account-header-inner"><Brand /><div className="account-header-actions"><Link className="account-back" href="/mon-espace">Mon espace</Link><Link className="account-back" href="/catalogue">Catalogue</Link></div></div></header>
      <section className="container my-reports-shell">
        <div className="my-reports-heading"><span className="seller-section-eyebrow">SÉCURITÉ DE LA COMMUNAUTÉ</span><h1>Mes signalements.</h1><p>Suivez les annonces que vous avez signalées à l’équipe Jema.</p></div>
        {error && <div className="form-error account-error" role="alert"><span className="error-mark">!</span><span>{error}</span></div>}
        {loading ? <div className="account-loading"><span className="spinner" /> Chargement de vos signalements…</div> : reports.length ? (
          <section className="my-reports-list" aria-label="Mes signalements">
            {reports.map((report) => <article className="my-report-card" key={report.id}>
              <div className="my-report-status"><span className={`my-report-status-dot status-${report.status}`} /><span>{statusLabels[report.status]}</span><time dateTime={report.createdAt}>{new Intl.DateTimeFormat('fr-CD', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(report.createdAt))}</time></div>
              <h2>{report.targetTitle || 'Annonce indisponible'}</h2>
              <div className="my-report-reason">{report.reasonLabel}</div>
              {report.details && <p>{report.details}</p>}
              {report.targetSlug && report.targetStatus === 'published' && <Link href={`/annonce/${encodeURIComponent(report.targetSlug)}`}>Voir l’annonce <span aria-hidden="true">↗</span></Link>}
              {report.status === 'open' && <small>Votre signalement est bien reçu et sera examiné par l’équipe de modération.</small>}
              {report.status === 'reviewing' && <small>Un membre de l’équipe examine actuellement ce signalement.</small>}
              {report.status === 'actioned' && <small>Jema a pris une mesure concernant cette annonce.</small>}
              {report.status === 'dismissed' && <small>Après examen, l’équipe n’a pas modifié l’annonce.</small>}
            </article>)}
          </section>
        ) : <section className="my-reports-empty"><span aria-hidden="true">✓</span><h2>Aucun signalement pour le moment</h2><p>Si une annonce vous semble trompeuse ou contraire aux règles, vous pourrez la signaler depuis sa page.</p><Link className="button button-quiet" href="/catalogue">Retour au catalogue</Link></section>}
      </section>
    </main>
  );
}
