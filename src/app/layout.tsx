import type { Metadata, Viewport } from 'next';
import { Familjen_Grotesk } from 'next/font/google';
import Link from 'next/link';
import './globals.css';

// latin-ext holds the cedi sign.
const familjen = Familjen_Grotesk({ subsets: ['latin', 'latin-ext'], variable: '--font-familjen' });

export const metadata: Metadata = {
  title: { default: 'Ferds Rentals', template: '%s | Ferds Rentals' },
  description: 'Car rental in Ghana. No online payment. Pay in full when you receive the car.',
};
export const viewport: Viewport = { themeColor: '#10233d' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" data-scroll-behavior="smooth" className={familjen.variable}>
      <body className="relative flex min-h-svh flex-col font-sans antialiased">
        <div className="backdrop" />
        <a href="#main" className="pill sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-30">
          Skip to content
        </a>
        <main id="main" tabIndex={-1} className="flex-1 outline-none">{children}</main>
        <footer className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-x-8 px-5 py-8 md:px-[5vw]">
          <Link href="/" className="flex min-h-11 items-center text-xl font-bold tracking-tight">Ferds Rentals</Link>
          <Link href="/terms" className="flex min-h-11 items-center underline underline-offset-4">Terms and conditions</Link>
          <p>Ghana. No online payment.</p>
        </footer>
      </body>
    </html>
  );
}
