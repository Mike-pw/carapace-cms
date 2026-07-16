import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';
import './header.css';

export const metadata: Metadata = {
  title: 'Carapace',
  description: 'A git-native, MCP-driven blog.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <header className="site-header">
          <Link href="/">Carapace</Link>
        </header>
        {children}
      </body>
    </html>
  );
}
