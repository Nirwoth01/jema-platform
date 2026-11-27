import Link from 'next/link';
import { Brand } from './Brand';

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-main">
        <div className="footer-brand-block">
          <Brand light />
          <p>La place où les idées, les biens<br />et les talents se rencontrent.</p>
        </div>
        <div className="footer-column">
          <span className="footer-label">Découvrir</span>
          <a href="#univers">Nos univers</a>
          <a href="#comment-ca-marche">Comment ça marche</a>
          <a href="#echanges">Les échanges</a>
        </div>
        <div className="footer-column">
          <span className="footer-label">Votre compte</span>
          <Link href="/inscription">Créer un compte</Link>
          <Link href="/connexion">Se connecter</Link>
          <Link href="/inscription">Vendre sur Jema</Link>
        </div>
        <div className="footer-note">
          <span className="footer-note-icon">J.</span>
          <p>Imaginé en RDC,<br /><strong>pour se rapprocher.</strong></p>
        </div>
      </div>
      <div className="footer-bottom">
        <span>© 2026 Jema. Fait avec intention.</span>
        <span>République démocratique du Congo <span aria-hidden="true">·</span> CDF &amp; USD</span>
      </div>
    </footer>
  );
}
