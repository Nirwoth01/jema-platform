import Link from 'next/link';
import { Brand } from './Brand';
import { Icon } from './Icon';

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-main">
        <div className="footer-brand-block">
          <Brand light />
          <p>La place où les idées, les biens et les talents se rencontrent.</p>
          <span className="footer-origin"><Icon name="globe" /> Imaginée en RDC</span>
        </div>

        <nav className="footer-column" aria-label="Découvrir Jema">
          <span className="footer-label">Explorer</span>
          <Link href="/catalogue">Catalogue</Link>
          <Link href="/#univers">Nos univers</Link>
          <Link href="/#comment-ca-marche">Comment ça marche</Link>
          <Link href="/#echanges">Les échanges</Link>
        </nav>

        <nav className="footer-column" aria-label="Votre compte Jema">
          <span className="footer-label">Votre compte</span>
          <Link href="/panier">Mon panier</Link>
          <Link href="/connexion">Se connecter</Link>
          <Link href="/inscription">Créer un compte</Link>
        </nav>

        <div className="footer-seller-card">
          <span className="footer-seller-kicker">POUR LES VENDEURS</span>
          <h2>Votre activité mérite sa place.</h2>
          <p>Présentez votre boutique et faites découvrir vos produits ou vos services.</p>
          <Link className="button button-primary footer-seller-button" href="/mon-espace/vendeur">
            Ouvrir mon espace vendeur <Icon name="arrow-up-right" />
          </Link>
        </div>
      </div>

      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} Jema. Fait avec intention.</span>
        <span>République démocratique du Congo <span aria-hidden="true">·</span> CDF &amp; USD</span>
      </div>
    </footer>
  );
}
