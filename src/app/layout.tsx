import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { PrePushAnalytics } from "@/components/PrePushAnalytics";
import { CORE_RULES } from "@/lib/scanner/rules";
import "./globals.css";

// ── Typography ──

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

// ── Metadata ──

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"),
  title: "PrePush: Cek Secret & Konfigurasi Sebelum Git Push",
  description:
    `Pemindai keamanan konfigurasi stateless dengan sensor secret lokal (***REDACTED***), ${CORE_RULES.length} aturan inti, keputusan Siap Push, dan saran patch siap salin.`,
  openGraph: {
    title: "PrePush: Cek Secret & Konfigurasi Sebelum Git Push",
    description:
      "Deteksi API key bocor dan salah konfigurasi pada .env, Dockerfile, docker-compose.yml, dan repo GitHub publik sebelum git push.",
    images: [
      {
        url: "/og-image.svg",
        width: 1200,
        height: 630,
        alt: "PrePush Repo & Config Security Guard",
      },
    ],
    type: "website",
    locale: "id_ID",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

// ── Root Layout ──

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <a href="#main-content" className="skip-link">
          Langsung ke area pemindaian
        </a>
        {children}
        <PrePushAnalytics />
      </body>
    </html>
  );
}
