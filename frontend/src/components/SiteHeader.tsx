'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Brand } from './Brand';
import { Icon } from './Icon';

export function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="site-header">
      <div className="header-inner">
        <Brand />
        <button
          className="icon-button mobile-menu-button"
          type="button"
          aria-label={menuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <Icon name={menuOpen ? 'close' : 'menu'} />
        </button>
        <nav className={`main-nav${menuOpen ? ' main-nav-open' : ''}`} aria-label="Navigation principale">
          <Link href="/catalogue" onClick={() => setMenuOpen(false)}>Catalogue</Link>
          <Link href="/#univers" onClick={() => setMenuOpen(false)}>Les univers</Link>
          <Link href="/#comment-ca-marche" onClick={() => setMenuOpen(false)}>Comment ça marche</Link>
          <Link href="/#echanges" onClick={() => setMenuOpen(false)}>Les échanges</Link>
          <div className="mobile-nav-actions">
            <Link className="button button-quiet" href="/panier">Mon panier</Link>
            <Link className="button button-quiet" href="/connexion">Se connecter</Link>
            <Link className="button button-primary" href="/inscription">Rejoindre Jema <Icon name="arrow-up-right" /></Link>
          </div>
        </nav>
        <div className="header-actions">
          <Link className="header-login" href="/panier">Panier</Link>
          <Link className="header-login" href="/connexion">Connexion</Link>
          <Link className="button button-primary header-join" href="/inscription">Rejoindre Jema <Icon name="arrow-up-right" /></Link>
        </div>
      </div>
    </header>
  );
}
