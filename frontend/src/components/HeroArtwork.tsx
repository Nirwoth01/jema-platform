import { Icon } from './Icon';

export function HeroArtwork() {
  return (
    <div className="hero-artwork" aria-label="Aperçu de la place de marché Jema">
      <div className="artwork-topline">
        <span className="marketplace-mark">J</span>
        <span className="marketplace-name">Marché Jema</span>
        <span className="artwork-location"><Icon name="globe" /> Kinshasa</span>
      </div>
      <div className="artwork-search"><Icon name="search" /><span>Rechercher un article, un service…</span><kbd>⌘ K</kbd></div>
      <div className="artwork-categories">
        <span className="active">Pour vous</span><span>Maison</span><span>Mode</span><span>Services</span>
      </div>
      <div className="artwork-featured">
        <div className="product-image">
          <span className="product-tag">FAIT EN RDC</span>
          <span className="product-orb" />
          <span className="product-basket" />
        </div>
        <div className="product-details">
          <span className="product-kicker">MAISON · KINSHASA</span>
          <h3>Panier tressé<br />à la main</h3>
          <p>Une création locale, façonnée avec soin.</p>
          <div className="product-price">38 000 <span>CDF</span></div>
          <div className="product-seller">
            <span className="seller-avatar">JM</span>
            <span><strong>Maison Kivu</strong><small>Vendeur vérifié</small></span>
            <Icon name="check" />
          </div>
        </div>
      </div>
      <div className="artwork-bottom"><span className="artwork-dot" /><span>Une annonce près de chez vous</span><span>CDF · USD</span></div>
      <div className="artwork-sticker"><span className="sticker-icon"><Icon name="message" /></span><span>Discussion ouverte<strong>Proposez votre prix</strong></span></div>
    </div>
  );
}
