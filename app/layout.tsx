import type { Metadata } from "next";
import Link from "next/link";
import { Geist_Mono } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";

const inter = localFont({
  variable: "--font-inter",
  display: "swap",
  src: [
    { path: "./fonts/Inter-400.woff2", weight: "400" },
    { path: "./fonts/Inter-500.woff2", weight: "500" },
    { path: "./fonts/Inter-600.woff2", weight: "600" },
  ],
});
const interDisplay = localFont({
  variable: "--font-inter-display",
  display: "swap",
  src: [
    { path: "./fonts/InterDisplay-400.woff2", weight: "400" },
    { path: "./fonts/InterDisplay-500.woff2", weight: "500" },
  ],
});
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "OAuth Setup Navigator", template: "%s · OAuth Setup Navigator" },
  description:
    "Evidence-backed guides for registering a provider OAuth app and getting it approved, for AI agent builders using Composio.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${interDisplay.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <header className="sticky top-0 z-20 border-b border-border bg-bg/90 backdrop-blur">
          <nav className="mx-auto flex h-16 max-w-5xl items-center gap-6 px-4 sm:px-6">
            <Link href="/" className="font-display text-[17px] tracking-[-0.02em]">
              <span className="hidden sm:inline">OAuth Setup Navigator</span>
              <span className="sm:hidden">OAuth Navigator</span>
            </Link>
            <div className="ml-auto flex items-center gap-1 text-sm text-muted">
              <Link href="/live/gmail" className="hidden rounded-full px-3 py-2 hover:text-fg sm:inline">Agent run</Link>
              <Link href="/audit" className="rounded-full px-3 py-2 hover:text-fg">Audit</Link>
              <Link href="/about" className="hidden rounded-full px-3 py-2 hover:text-fg sm:inline">About</Link>
              <Link href="/walkthrough" className="ml-2 inline-flex min-h-9 items-center rounded-full bg-fg px-4 text-[13px] font-medium text-bg transition-colors duration-150 hover:bg-[#d4d4d4]">
                <span className="hidden sm:inline">Sample walkthrough</span>
                <span className="sm:hidden">Walkthrough</span>
              </Link>
            </div>
          </nav>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-border">
          <div className="mx-auto flex max-w-5xl flex-wrap gap-x-6 gap-y-2 px-4 py-8 text-xs text-subtle sm:px-6">
            <Link href="/about" className="hover:text-fg sm:hidden">About</Link>
            <Link href="/live/gmail" className="hover:text-fg sm:hidden">Agent run</Link>
            <span>
            Independent tool for developers building on Composio. Not affiliated with any provider. Verify dates on each guide; pricing and review queues change.</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
