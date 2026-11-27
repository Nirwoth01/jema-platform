import Link from 'next/link';
import Image from 'next/image';

export function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link className={`brand${light ? ' brand-light' : ''}`} href="/" aria-label="Jema, accueil">
      <Image className="brand-logo" src="/logo-jema.png" alt="" aria-hidden="true" width={1038} height={679} />
      <span className="brand-name">jema<span>.</span></span>
    </Link>
  );
}
