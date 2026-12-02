import type { Metadata, Viewport } from "next";
import { Anton, Inter } from "next/font/google";
import { SITE } from "@/lib/site";
import "./globals.css";

// Anton: display condensada e impactante (estilo urbano/radial) para títulos.
const anton = Anton({ variable: "--font-anton", weight: "400", subsets: ["latin"], display: "swap" });
// Inter: muy legible en móviles y a distancia en TV.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `${SITE.name} · ${SITE.tagline}`, template: `%s | ${SITE.name}` },
  description: SITE.description,
  applicationName: SITE.name,
  manifest: "/manifest.json",
  keywords: ["Modo Radio", "radio online", "radio en vivo", "música variada", "tendencia", "radio por internet"],
  appleWebApp: { capable: true, title: SITE.name, statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  openGraph: {
    type: "website",
    siteName: SITE.name,
    title: `${SITE.name} · ${SITE.tagline}`,
    description: SITE.description,
    url: "/",
    locale: "es_ES",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: SITE.name }],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE.name} · ${SITE.tagline}`,
    description: SITE.description,
    images: ["/og.png"],
  },
};

export const viewport: Viewport = {
  themeColor: SITE.themeColor,
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

/**
 * Captura `beforeinstallprompt` lo antes posible: Chrome puede dispararlo antes de
 * que React hidrate y, si nadie lo escucha, se pierde. InstallButton lo recoge luego.
 */
const INSTALL_PROMPT_SCRIPT = `window.__modoInstallPrompt=null;window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__modoInstallPrompt=e;window.dispatchEvent(new Event('modo:installable'));});`;

const JSON_LD = {
  "@context": "https://schema.org",
  "@type": "RadioStation",
  name: SITE.name,
  slogan: SITE.tagline,
  description: SITE.description,
  url: SITE.url,
  logo: `${SITE.url}/icons/icon-512.png`,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang={SITE.locale} className={`${anton.variable} ${inter.variable} antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: INSTALL_PROMPT_SCRIPT }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />
      </head>
      <body className="min-h-dvh bg-ink-950 font-sans text-silver">{children}</body>
    </html>
  );
}
