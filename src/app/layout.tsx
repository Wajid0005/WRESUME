import type { Metadata, Viewport } from 'next';
import { Shippori_Mincho } from 'next/font/google';
import './globals.css';

const shipporiMincho = Shippori_Mincho({
  weight: ['500', '600'],
  subsets: ['latin'],
  variable: '--font-shippori-mincho',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'WRESUME — Your career, kept in one place.',
  description:
    'Minimalist personal career vault and single-page A4 ATS resume builder.',
  applicationName: 'WRESUME',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'WRESUME',
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  themeColor: '#F7F5F0',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${shipporiMincho.variable} h-full`}>
      <body className="min-h-full bg-[#F7F5F0] text-[#1C1C1E]">
        {children}
      </body>
    </html>
  );
}
