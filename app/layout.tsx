import type { Metadata, Viewport } from "next";
import { Montserrat, Playfair_Display, Ubuntu } from "next/font/google";
import "./globals.css";
import { Guard } from "@/components/Guard";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { StoreProvider } from "@/components/Store";
import { CatalogProvider } from "@/components/Catalog";
import { Balloons, CartBar, Footer, Header, ProductSheet, SentSheet, Toast } from "@/components/Chrome";

const serif = Playfair_Display({ subsets: ["latin"], weight: ["700"], variable: "--f-serif", display: "swap" });
const display = Montserrat({ subsets: ["latin"], weight: ["600", "700", "800"], variable: "--f-display", display: "swap" });
const body = Ubuntu({ subsets: ["latin"], weight: ["400", "500", "700"], variable: "--f-body", display: "swap" });

const TITLE = "Sabores do Sul — Salgados, Pães e Cucas em Palmas-TO";
const DESCRIPTION = "Salgados fritos e assados, buffet de minis e bolos caseiros sob encomenda em Palmas-TO. Monte seu pedido e envie pelo WhatsApp.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  robots: { index: true, follow: true },
  alternates: { canonical: "./" },
  openGraph: { type: "website", locale: "pt_BR", siteName: SITE_NAME, title: TITLE, description: DESCRIPTION, url: "./", images: [{ url: "/og.jpg", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["/og.jpg"] },
};

/* what search engines read about the business */
const BUSINESS = {
  "@context": "https://schema.org",
  "@type": "Bakery",
  name: SITE_NAME,
  description: DESCRIPTION,
  url: SITE_URL,
  image: `${SITE_URL}/og.jpg`,
  telephone: "+55 63 99220-2561",
  address: { "@type": "PostalAddress", addressLocality: "Palmas", addressRegion: "TO", addressCountry: "BR" },
  sameAs: ["https://www.instagram.com/saboresdosulpalmas/"],
};
export const viewport: Viewport = { themeColor: "#FFFFFF" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${serif.variable} ${display.variable} ${body.variable}`}>
      <body>
        <a href="#main-content" className="skip-link">Ir para o conteúdo</a>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(BUSINESS) }} />
        <noscript><style>{`[data-stagger]>*{opacity:1!important}`}</style></noscript>
        <CatalogProvider>
          <StoreProvider>
            <div className="shell">
              <Header />
              <main id="main-content">{children}</main>
              <Footer />
            </div>
            <CartBar />
            <Toast />
            <ProductSheet />
            <SentSheet />
            <Balloons />
            <Guard />
          </StoreProvider>
        </CatalogProvider>
      </body>
    </html>
  );
}
