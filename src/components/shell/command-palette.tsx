"use client";

import { Command } from "cmdk";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { Bot, Brain, CalendarDays, CalendarPlus, FolderKanban, Inbox, LogOut, Maximize2, Monitor, Moon, NotebookPen, PanelLeft, Plus, Search, Sun } from "lucide-react";
import { NAV, isAvailable } from "@/lib/nav";
import { signOutAction } from "@/app/(app)/actions";
import { setThemeMode, type ThemeMode } from "@/lib/theme";

const OPEN_EVENT = "cortex:command-palette";
export function openCommandPalette() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

export type PaletteProject = { slug: string; name: string; color: string };

const itemCls = "flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-300 aria-selected:bg-neon/10 aria-selected:text-ink data-[disabled=true]:cursor-not-allowed data-[disabled=true]:opacity-40";
const groupCls = "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.2em] [&_[cmdk-group-heading]]:text-slate-500";

/** Busca global (Ctrl/Cmd + K): navegação, ações e os projetos do usuário. */
export function CommandPalette({ projects }: { projects: PaletteProject[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [, startTransition] = useTransition();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) { e.preventDefault(); setOpen((v) => !v); }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener(OPEN_EVENT, onOpen); };
  }, []);

  const theme = (m: ThemeMode) => { setThemeMode(m); setOpen(false); };
  const go = useCallback((href: string) => { setOpen(false); router.push(href); }, [router]);

  const toggleSidebar = () => {
    const collapsed = document.cookie.includes("cortex-sidebar=collapsed");
    document.cookie = `cortex-sidebar=${collapsed ? "open" : "collapsed"}; path=/; max-age=31536000; samesite=lax`;
    setOpen(false);
    router.refresh();
  };

  return (
    <Command.Dialog open={open} onOpenChange={setOpen} label="Buscar no Cortex"
      overlayClassName="fixed inset-0 z-50 bg-void/70 backdrop-blur-sm"
      contentClassName="fixed left-1/2 top-[12vh] z-50 w-[min(640px,calc(100vw-24px))] -translate-x-1/2 overflow-hidden rounded-2xl border border-line bg-abyss/95 shadow-neon backdrop-blur-2xl">
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search className="size-4 text-neon" />
        <Command.Input autoFocus value={query} onValueChange={setQuery} placeholder="Buscar telas, projetos, memória e ações..." className="h-14 w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-slate-500" />
        <kbd className="rounded border border-line px-1.5 font-mono text-[10px] text-slate-500">Esc</kbd>
      </div>
      <Command.List className="max-h-[min(60vh,440px)] overflow-y-auto p-2">
        <Command.Empty className="px-3 py-8 text-center text-sm text-slate-500">Nada encontrado.</Command.Empty>

        <Command.Group heading="Ir para" className={groupCls}>
          {NAV.map((n) => {
            const Icon = n.icon;
            const ok = isAvailable(n);
            return (
              <Command.Item key={n.href} value={`${n.label} ${(n.keywords ?? []).join(" ")}`} disabled={!ok} onSelect={() => go(n.href)} className={itemCls}>
                <Icon className="size-4 text-slate-500" />{n.label}
                {!ok && <span className="ml-auto font-mono text-[10px] text-slate-500">Etapa {n.stage}</span>}
              </Command.Item>
            );
          })}
        </Command.Group>

        {projects.length > 0 && (
          <Command.Group heading="Projetos" className={groupCls}>
            {projects.map((p) => (
              <Command.Item key={p.slug} value={`projeto ${p.name}`} onSelect={() => go(`/projetos/${p.slug}`)} className={itemCls}>
                <FolderKanban className="size-4" style={{ color: p.color }} />{p.name}
              </Command.Item>
            ))}
          </Command.Group>
        )}

        {query.trim().length >= 2 && (
          <Command.Group heading="Memória" className={groupCls} forceMount>
            <Command.Item forceMount value={`cortex perguntar ${query}`} onSelect={() => go(`/assistente?q=${encodeURIComponent(query.trim())}`)} className={itemCls}><Bot className="size-4 text-slate-500" />Perguntar ao Cortex: “{query.trim()}”</Command.Item>
            <Command.Item forceMount value={`memoria busca ${query}`} onSelect={() => go(`/memoria?q=${encodeURIComponent(query.trim())}`)} className={itemCls}><Brain className="size-4 text-slate-500" />Buscar “{query.trim()}” na memória</Command.Item>
          </Command.Group>
        )}
        <Command.Group heading="Aparência" className={groupCls}>
          <Command.Item value="tema modo claro luz lampada acender dia" onSelect={() => theme("light")} className={itemCls}><Sun className="size-4 text-slate-500" />Modo claro</Command.Item>
          <Command.Item value="tema modo escuro noturno apagar luz lampada noite" onSelect={() => theme("dark")} className={itemCls}><Moon className="size-4 text-slate-500" />Modo escuro</Command.Item>
          <Command.Item value="tema modo automatico sistema aparelho" onSelect={() => theme("system")} className={itemCls}><Monitor className="size-4 text-slate-500" />Tema do sistema (automático)</Command.Item>
        </Command.Group>
        <Command.Group heading="Ações" className={groupCls}>
          <Command.Item value="capturar ideia anotar guardar memoria nota link codigo prompt" onSelect={() => go("/memoria")} className={itemCls}><Inbox className="size-4 text-slate-500" />Capturar na memória</Command.Item>
          <Command.Item value="nova nota memoria resumo glossario" onSelect={() => go("/memoria/nova")} className={itemCls}><NotebookPen className="size-4 text-slate-500" />Nova nota</Command.Item>
          <Command.Item value="novo lançamento despesa receita gasto finanças" onSelect={() => go("/financas")} className={itemCls}><Plus className="size-4 text-slate-500" />Novo lançamento</Command.Item>
          <Command.Item value="novo evento compromisso reunião agenda" onSelect={() => go("/agenda/evento/novo")} className={itemCls}><CalendarPlus className="size-4 text-slate-500" />Novo evento na agenda</Command.Item>
          <Command.Item value="agenda hoje compromissos do dia" onSelect={() => go("/agenda?v=dia")} className={itemCls}><CalendarDays className="size-4 text-slate-500" />Agenda de hoje</Command.Item>
          <Command.Item value="modo foco assistente cortex voz" onSelect={() => go("/assistente")} className={itemCls}><Maximize2 className="size-4 text-slate-500" />Abrir o assistente em modo foco</Command.Item>
          <Command.Item value="recolher expandir menu lateral" onSelect={toggleSidebar} className={itemCls}><PanelLeft className="size-4 text-slate-500" />Recolher ou expandir o menu</Command.Item>
          <Command.Item value="sair logout encerrar sessão" onSelect={() => { setOpen(false); startTransition(() => signOutAction()); }} className={itemCls}><LogOut className="size-4 text-slate-500" />Sair desta sessão</Command.Item>
        </Command.Group>
      </Command.List>
    </Command.Dialog>
  );
}
