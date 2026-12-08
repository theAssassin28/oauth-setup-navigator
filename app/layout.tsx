import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { KeyRound } from "lucide-react";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "OAuth Setup Navigator", template: "%s · OAuth Setup Navigator" },
  description:
    "Evidence-backed guides for registering a provider OAuth app and getting it approved, for AI agent builders using Composio.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <header className="sticky top-0 z-20 border-b border-border bg-bg/85 backdrop-blur">
          <nav className="mx-auto flex h-14 max-w-5xl items-center gap-6 px-4 sm:px-6">
            <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <span className="grid size-7 place-items-center rounded-md bg-accent text-accent-fg">
                <KeyRound className="size-4" aria-hidden />
              </span>
              <span className="hidden sm:inline">OAuth Setup Navigator</span>
              <span className="sm:hidden">OAuth Navigator</span>
            </Link>
            <div className="ml-auto flex items-center gap-5 text-sm text-muted">
              <Link href="/" className="hover:text-fg">Guides</Link>
              <Link href="/audit" className="hover:text-fg">Audit</Link>
              <Link href="/about" className="hover:text-fg">About</Link>
            </div>
          </nav>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-border">
          <div className="mx-auto max-w-5xl px-4 py-6 text-xs text-subtle sm:px-6">
            Independent tool for developers building on Composio. Not affiliated with any provider. Verify dates on each guide; pricing and review queues change.
          </div>
        </footer>
      </body>
    </html>
  );
}
