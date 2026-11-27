import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { DM_Sans } from 'next/font/google';
import './globals.css';

const sansFont = DM_Sans({
  variable: '--font-dm-sans',
  subsets: ['latin'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'Jema — La place d’échange en RDC',
    template: '%s — Jema',
  },
  description: 'Une place locale pour acheter, vendre et échanger des biens et des services en République démocratique du Congo.',
  applicationName: 'Jema',
  appleWebApp: { capable: true, title: 'Jema' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0b100e',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="fr" className={sansFont.variable}>
      <body>{children}</body>
    </html>
  );
}
