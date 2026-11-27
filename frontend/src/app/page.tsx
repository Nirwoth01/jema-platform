import Link from 'next/link';
import { HeroArtwork } from '@/components/HeroArtwork';
import { Icon } from '@/components/Icon';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';

const universes = [
  {
    number: '01',
    title: 'Objets & maison',
    text: 'Ce qui rend la vie plus belle, plus simple, plus à vous.',
    icon: 'bag' as const,
    tint: 'universe-saffron',
  },
  {
    number: '02',
    title: 'Talents & services',
    text: 'Les savoir-faire de proximité trouvent leur public.',
    icon: 'spark' as const,
    tint: 'universe-lilac',
  },
  {
    number: '03',
    title: 'Créations d’ici',
    text: 'Des pièces uniques, racontées par celles et ceux qui les font.',
    icon: 'globe' as const,
    tint: 'universe-clay',
  },
  {
    number: '04',
    title: 'Échanges en groupe',
    text: 'Des idées qui circulent et des communautés qui se créent.',
    icon: 'message' as const,
    tint: 'universe-blue',
  },
];

const steps = [
  { number: '01', title: 'Vous découvrez', text: 'Parcourez des biens, des services et des idées près de vous.' },
  { number: '02', title: 'Vous échangez', text: 'Posez vos questions et discutez du prix directement, en toute clarté.' },
  { number: '03', title: 'Vous concluez', text: 'Achetez, vendez ou confiez votre recherche à l’équipe Jema.' },
];

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main>
        <section className="hero-section">
          <div className="hero-grid container">
            <div className="hero-copy">
              <div className="eyebrow"><span className="eyebrow-line" /> LA PLACE D’ÉCHANGE EN RDC</div>
              <h1>Les bonnes choses<br /><em>se trouvent</em> <span>ensemble.</span></h1>
              <p className="hero-lede">Jema rapproche les personnes autour des biens, des services et des idées. Une place ouverte pour découvrir, discuter et trouver un accord.</p>
              <div className="hero-actions">
                <Link className="button button-primary button-large" href="/catalogue">Parcourir le catalogue <Icon name="arrow-up-right" /></Link>
                <a className="text-link" href="#comment-ca-marche">Découvrir comment ça marche <Icon name="arrow" /></a>
              </div>
              <div className="hero-footnote">
                <div className="avatar-stack" aria-hidden="true"><span>J</span><span>→</span><span>+</span></div>
                <p>Une place pensée ici,<br /><strong>pour tout le monde.</strong></p>
                <span className="footnote-divider" />
                <span className="currency-note">CDF <i>·</i> USD</span>
              </div>
            </div>
            <div className="hero-visual-wrap"><HeroArtwork /></div>
          </div>
          <div className="hero-ribbon" aria-label="Les engagements de Jema">
            <div className="container ribbon-inner"><span>Biens &amp; services</span><i>✳</i><span>Marchandage ouvert</span><i>✳</i><span>Échanges privés &amp; groupes</span><i>✳</i><span>RDC, ensemble</span></div>
          </div>
        </section>

        <section className="universe-section section-pad" id="univers">
          <div className="container">
            <div className="section-heading">
              <div><div className="eyebrow"><span className="eyebrow-line" /> VOTRE PLACE, VOS ENVIES</div><h2>Un monde de choses<br /><em>à faire circuler.</em></h2></div>
              <p>Ce que vous cherchez, ce que vous savez faire, ce que vous avez à proposer : il y a une place pour chaque échange.</p>
            </div>
            <div className="universe-grid">
              {universes.map((item) => (
                <Link className={`universe-card ${item.tint}`} href="/catalogue" key={item.number}>
                  <div className="universe-card-top"><span className="card-number">{item.number} <span>/ 04</span></span><span className="universe-icon"><Icon name={item.icon} /></span></div>
                  <div><h3>{item.title}</h3><p>{item.text}</p></div>
                  <span className="card-arrow"><Icon name="arrow-up-right" /></span>
                </Link>
              ))}
            </div>
            <div className="universe-bottomline"><span>LE MARCHÉ BOUGE QUAND TOUT LE MONDE Y PREND PART.</span><span>FAIT POUR LA RDC <span className="tiny-star">✳</span></span></div>
          </div>
        </section>

        <section className="manifesto-section" id="echanges">
          <div className="container manifesto-grid">
            <div className="manifesto-mark" aria-hidden="true"><span>J</span><i>✳</i></div>
            <div className="manifesto-copy">
              <div className="eyebrow eyebrow-light"><span className="eyebrow-line" /> PLUS QU’UNE PETITE ANNONCE</div>
              <h2>La valeur d’un échange,<br /><em>c’est aussi la rencontre.</em></h2>
              <p>Sur Jema, on peut prendre le temps de poser une question, de négocier, de se mettre d’accord. En tête-à-tête ou en groupe, chaque conversation rapproche.</p>
              <Link className="button button-light button-large" href="/inscription">Rejoindre la conversation <Icon name="arrow-up-right" /></Link>
            </div>
            <div className="quote-card">
              <div className="quote-symbol">“</div>
              <p>Un bon échange commence par une bonne conversation.</p>
              <div className="quote-rule" /><span>LA PROMESSE JEMA</span>
              <div className="quote-orbit orbit-one" /><div className="quote-orbit orbit-two" />
            </div>
          </div>
        </section>

        <section className="steps-section section-pad" id="comment-ca-marche">
          <div className="container">
            <div className="section-heading steps-heading">
              <div><div className="eyebrow"><span className="eyebrow-line" /> SIMPLE COMME UN BON ÉCHANGE</div><h2>De la découverte<br /><em>au « c’est conclu ».</em></h2></div>
              <p>Jema met les personnes en contact. Vous gardez la parole, le choix et le plaisir de trouver le bon accord.</p>
            </div>
            <div className="steps-grid">
              {steps.map((step, index) => (
                <article className="step-card" key={step.number}>
                  <div className="step-top"><span>{step.number}</span>{index < steps.length - 1 && <span className="step-connector" />}</div>
                  <h3>{step.title}</h3><p>{step.text}</p>
                  <span className="step-dot" aria-hidden="true" />
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="final-cta-section">
          <div className="container final-cta-card">
            <div className="final-cta-orb" aria-hidden="true" />
            <div className="final-cta-copy"><div className="eyebrow eyebrow-light"><span className="eyebrow-line" /> LA PLACE EST À VOUS</div><h2>Et si le prochain<br /><em>bon échange était le vôtre ?</em></h2><p>Ouvrez votre compte et donnez vie à la suite de Jema.</p></div>
            <Link className="button button-light button-large" href="/inscription">Créer mon compte <Icon name="arrow-up-right" /></Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
