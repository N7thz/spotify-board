import type { Metadata } from 'next';
import AppPreferences from '@/components/AppPreferences';
import './globals.css';

export const metadata: Metadata = { title: 'Poster · álbuns mais ouvidos' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body>
        <AppPreferences>{children}</AppPreferences>
      </body>
    </html>
  );
}
