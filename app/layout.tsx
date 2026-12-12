import type { Metadata } from "next";
import "./globals.css";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import AffiliateClickBeacon from "@/components/AffiliateClickBeacon";

export const metadata: Metadata = {
  title: "LifetimeDeals — software lifetime deals",
  description: "Lifetime deals on software for marketers and affiliates.",
};

/** Root layout: header, page content, footer on every page. */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col bg-white text-gray-900">
        <AffiliateClickBeacon />
        <Header />
        <main className="flex-1">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
