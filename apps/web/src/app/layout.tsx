import type { Metadata, Viewport } from 'next';
import './globals.css';
import { NetworkStatusProvider } from '@/components/providers/NetworkStatusProvider';
import { AuthProvider } from '@/components/providers/AuthProvider';
import { PwaInstallProvider } from '@/components/pwa/PwaInstallProvider';

export const metadata: Metadata = {
  title: 'Gestion Commerciale & Vitrine QR — Chakir’s Entreprise',
  description:
    'Plateforme SaaS de gestion commerciale multi-boutiques avec isolation par base de données dédiée et vitrine e-commerce par QR code.',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'ShopControl',
  },
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: '/icon-192.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#0C2221',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400;1,600&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600;700&display=swap"
        />
      </head>
      <body className="min-h-screen font-sans text-sm leading-relaxed">
        <NetworkStatusProvider>
          <PwaInstallProvider>
            <AuthProvider>{children}</AuthProvider>
          </PwaInstallProvider>
        </NetworkStatusProvider>
      </body>
    </html>
  );
}
