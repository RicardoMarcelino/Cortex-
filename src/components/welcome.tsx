"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

const SLIDES = [
  { title: <>Seu segundo cérebro, <span className="text-neon">pronto</span> para ajudar</>, text: "Finanças, agenda, projetos e ideias num só lugar, organizados para você decidir melhor." },
  { title: <>Fale com o <span className="text-neon">Cortex</span></>, text: "Registre despesas, consulte contas e crie tarefas conversando. Nada é gravado sem a sua confirmação." },
  { title: <>Seus dados, <span className="text-neon">só seus</span></>, text: "Login individual, sessões protegidas e histórico de alterações. Sincroniza entre celular e computador." },
];

/** Boas-vindas em 3 passos no celular, na primeira visita (antes do login). */
export function Welcome() {
  const [show, setShow] = useState(false);
  const [i, setI] = useState(0);
  useEffect(() => {
    try { if (localStorage.getItem("cortex-boas-vindas") !== "1") setShow(true); } catch { setShow(true); }
  }, []);
  const close = () => { try { localStorage.setItem("cortex-boas-vindas", "1"); } catch {} setShow(false); };
  if (!show) return null;
  const s = SLIDES[i];

  // Portal no <body>: elementos com backdrop-filter (o cartão de login) prenderiam o position: fixed.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Boas-vindas ao CORTEX AI" className="keep-dark fixed inset-0 z-50 flex flex-col overflow-hidden bg-void lg:hidden"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/avatar/cortex-face.webp" alt="" className="absolute inset-x-0 top-0 h-[72%] w-full object-cover object-[50%_20%] animate-breathe [mask-image:linear-gradient(to_bottom,black_60%,transparent)]" />
      <div className="relative flex justify-end p-4">
        <button onClick={close} className="rounded-full bg-black/30 px-3 py-1.5 text-sm text-slate-200 backdrop-blur">Pular</button>
      </div>
      <div key={i} className="relative mt-auto animate-fade-up px-7 pb-8">
        <h1 className="text-[2rem] font-semibold leading-[1.15] text-ink">{s.title}</h1>
        <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-slate-300">{s.text}</p>
        <div className="mt-8 flex items-center justify-between">
          <div className="flex gap-1.5" aria-label={`Passo ${i + 1} de ${SLIDES.length}`}>
            {SLIDES.map((_, k) => (
              <button key={k} onClick={() => setI(k)} aria-label={`Ir para o passo ${k + 1}`} className={cn("h-2 rounded-full transition-all", k === i ? "w-6 bg-neon" : "w-2 bg-wash/30")} />
            ))}
          </div>
          <button onClick={() => (i < SLIDES.length - 1 ? setI(i + 1) : close())} aria-label={i < SLIDES.length - 1 ? "Próximo" : "Começar"}
            className="grid size-14 place-items-center rounded-full bg-gradient-to-br from-tech to-cyan-500 text-white shadow-[0_10px_30px_-6px_rgb(0_240_255/0.8)]">
            <ArrowRight className="size-6" />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
