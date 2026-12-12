import type { Metadata } from 'next';
import { Toaster } from 'sonner';
import { Providers } from '@/components/Providers';
import './globals.css';

export const metadata: Metadata = {
  title: 'Ancillary Choice Portal | PTU B.Tech (Batch 2025–2029)',
  description:
    'Puducherry Technological University ancillary course priority selection, Gmail OTP verification, CGPA merit allocation, and admin progress dashboard.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <a href="#main-content" className="skip-link visually-hidden">
          Skip to main content
        </a>
        <Providers>
          {children}
          <Toaster position="bottom-right" richColors closeButton />
        </Providers>
      </body>
    </html>
  );
}
