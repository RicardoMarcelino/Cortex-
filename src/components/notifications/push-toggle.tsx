"use client";

import { useEffect, useState } from "react";
import { BellOff, BellRing, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";

function keyBytes(base64url: string) {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type St = "carregando" | "sem-suporte" | "instalar" | "negado" | "desligado" | "ligado";

/** Liga ou desliga os avisos NESTE aparelho (cada celular ou computador se inscreve separado). */
export function PushToggle({ vapidKey, devices }: { vapidKey: string | null; devices: number }) {
  const [st, setSt] = useState<St>("carregando");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) { setSt(ios && !standalone ? "instalar" : "sem-suporte"); return; }
      if (Notification.permission === "denied") { setSt("negado"); return; }
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      setSt(sub ? "ligado" : "desligado");
    })().catch(() => setSt("sem-suporte"));
  }, []);

  const enable = async () => {
    if (!vapidKey) return;
    setBusy(true); setMsg(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setSt(perm === "denied" ? "negado" : "desligado"); setMsg("Sem permissão, o Cortex não consegue avisar neste aparelho."); return; }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey) });
      const r = await fetch("/api/notificacoes/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) { await sub.unsubscribe().catch(() => null); setMsg(j.error ?? "O servidor recusou a inscrição."); return; }
      setSt("ligado"); setMsg("Pronto: este aparelho vai receber os avisos.");
    } catch {
      setMsg("Não deu para ativar neste navegador. Tente pelo Chrome (Android) ou pelo app instalado na tela inicial (iPhone).");
    } finally { setBusy(false); }
  };

  const disable = async () => {
    setBusy(true); setMsg(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) { await fetch("/api/notificacoes/push", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }); await sub.unsubscribe(); }
      setSt("desligado"); setMsg("Avisos desligados neste aparelho.");
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-2" data-push={st}>
      <p className="flex items-center gap-2 text-sm text-slate-300"><Smartphone className="size-4 text-neon" />
        {devices ? `${devices} aparelho(s) inscrito(s).` : "Nenhum aparelho inscrito ainda."}
      </p>
      {!vapidKey ? (
        <p className="text-sm text-amber-200">Os avisos no celular estão desligados no servidor: faltam as chaves VAPID no .env (veja o README).</p>
      ) : st === "instalar" ? (
        <p className="text-sm text-slate-300">No iPhone, os avisos só funcionam com o Cortex instalado: toque em Compartilhar → <b>Adicionar à Tela de Início</b>, abra pelo ícone e volte aqui.</p>
      ) : st === "sem-suporte" ? (
        <p className="text-sm text-slate-400">Este navegador não recebe avisos. Use o Chrome no Android ou o Cortex instalado no iPhone.</p>
      ) : st === "negado" ? (
        <p className="text-sm text-amber-200">Os avisos foram bloqueados para este site. Libere nas configurações do navegador (cadeado ao lado do endereço → Notificações).</p>
      ) : st === "ligado" ? (
        <Button variant="ghost" size="sm" onClick={disable} disabled={busy}><BellOff />Desligar neste aparelho</Button>
      ) : st === "desligado" ? (
        <Button size="sm" onClick={enable} disabled={busy}><BellRing />{busy ? "Ativando..." : "Ativar neste aparelho"}</Button>
      ) : null}
      {msg && <p role="status" className="text-xs text-slate-400">{msg}</p>}
    </div>
  );
}
