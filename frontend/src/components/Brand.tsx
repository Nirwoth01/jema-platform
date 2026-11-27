import Link from 'next/link';

export function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link className={`brand${light ? ' brand-light' : ''}`} href="/" aria-label="Jema, accueil">
      <span className="brand-mark" aria-hidden="true"><span>J</span></span>
      <span className="brand-name">jema<span>.</span></span>
    </Link>
  );
}
