import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/bricolage-grotesque/wght.css';
import '@fontsource-variable/figtree/wght.css';
import '@fontsource-variable/geist-mono/wght.css';
import './globals.css';
import { Header } from '@/features/shell/Header';
import { PrimaryNav } from '@/features/shell/NavLinks';
import { RevealObserver } from '@/features/shell/Reveal';
import { themeBootScript } from '@/features/shell/ThemeToggle';
import { SITE } from '@/lib/routes';

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `${SITE.name} — ${SITE.tagline}`, template: `%s · ${SITE.name}` },
  description: SITE.description,
  applicationName: SITE.name,
  openGraph: { type: 'website', siteName: SITE.name, title: `${SITE.name} — ${SITE.tagline}`, description: SITE.description },
  icons: { icon: '/favicon.svg' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#18191c' },
    { media: '(prefers-color-scheme: light)', color: '#f3f3f5' },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      {/* The body is the app window: a fixed column of header, viewport and (on phones) the tab bar. */}
      <body>
        <a href="#main" className="btn btn-primary btn-sm fixed left-3 top-3 z-50 -translate-y-20 focus-visible:translate-y-0">
          Skip to content
        </a>
        <Header />
        <main id="main" className="app-viewport">
          {children}
        </main>
        <PrimaryNav variant="tabs" />
        <RevealObserver />
      </body>
    </html>
  );
}
