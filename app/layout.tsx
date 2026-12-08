import type { Metadata } from 'next';
import { Barlow_Condensed, Figtree } from 'next/font/google';
import './globals.css';

const figtree = Figtree({ subsets: ['latin'], variable: '--font-figtree' });
// letra condensada do pôster de álbum (livre, no espírito das fichas de disco)
const cond = Barlow_Condensed({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--font-cond' });

export const metadata: Metadata = { title: 'Poster · álbuns mais ouvidos' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${figtree.variable} ${cond.variable}`}>
      <body>{children}</body>
    </html>
  );
}
