import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import { ServiceWorkerRegister } from "@/components/pwa/sw-register";
import { FxRoot } from "@/components/fx/fx-root";

export const metadata: Metadata = {
  title: { default: "CORTEX AI", template: "%s · CORTEX AI" },
  description: "Pense melhor. Organize tudo. Construa o futuro.",
  applicationName: "CORTEX AI",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "CORTEX", statusBarStyle: "black-translucent" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#050811", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" className="dark">
      <body className="min-h-dvh bg-[#050811] font-sans text-slate-200 antialiased"><FxRoot />
        <ServiceWorkerRegister />{children}</body>
    </html>
  );
}
