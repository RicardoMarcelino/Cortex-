"use client";

// Último recurso: falha no próprio layout. Precisa trazer <html> e <body>, sem depender do CSS do app.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="pt-BR">
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", background: "#050811", color: "#e2e8f0", fontFamily: "system-ui, sans-serif", textAlign: "center", padding: 24 }}>
        <div role="alert" style={{ maxWidth: 420 }}>
          <h1 style={{ fontSize: 20, margin: 0 }}>O Cortex não conseguiu abrir</h1>
          <p style={{ color: "#94a3b8", fontSize: 14 }}>Seus dados estão seguros. Tente de novo em instantes.</p>
          {error.digest && <p style={{ color: "#64748b", fontSize: 12, fontFamily: "monospace" }}>código: {error.digest}</p>}
          <button type="button" onClick={reset} style={{ marginTop: 12, height: 40, padding: "0 16px", borderRadius: 12, border: "1px solid #22d3ee66", background: "#22d3ee1a", color: "#22d3ee", cursor: "pointer" }}>Tentar de novo</button>
        </div>
      </body>
    </html>
  );
}
