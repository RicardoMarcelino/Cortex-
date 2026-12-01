import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";

/**
 * Política de conteúdo: o navegador só carrega código, estilos e dados do próprio Cortex.
 * - script 'unsafe-inline' é exigido pelo Next sem nonce; 'unsafe-eval' só em desenvolvimento.
 * - imagens: do próprio app, fotos em data:/blob: (comprovantes) e a foto do perfil Google.
 * - form-action inclui o Google por causa do login com Google (o formulário redireciona para lá).
 * - connect-src 'self': o navegador nunca fala direto com a IA, o banco ou outros serviços.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://lh3.googleusercontent.com",
  "font-src 'self' data:",
  `connect-src 'self'${dev ? " ws:" : ""}`,
  "media-src 'self' blob:",
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com",
  ...(process.env.VERCEL ? ["upgrade-insecure-requests"] : []), // só no ar (https); local roda em http
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), geolocation=(), microphone=(self), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: { remotePatterns: [{ protocol: "https", hostname: "lh3.googleusercontent.com" }] },
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      // o service worker sempre é conferido de novo, para as atualizações chegarem logo
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
    ];
  },
};

export default nextConfig;
