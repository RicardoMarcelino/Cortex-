import { Bell, Brain, CalendarDays, FileBarChart, FolderKanban, LayoutDashboard, Mic, Settings, Wallet, type LucideIcon } from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Etapa em que o módulo ganha conteúdo; enquanto não chega, o item aparece desabilitado. */
  stage: number;
  keywords?: string[];
};

/** Etapa atual do projeto: itens com stage <= CURRENT_STAGE ficam ativos. */
export const CURRENT_STAGE = 9;

export const NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, stage: 3, keywords: ["dashboard", "painel", "home"] },
  { href: "/financas", label: "Finanças", icon: Wallet, stage: 4, keywords: ["dinheiro", "radar", "contas", "cartão"] },
  { href: "/agenda", label: "Agenda", icon: CalendarDays, stage: 5, keywords: ["calendário", "compromissos"] },
  { href: "/projetos", label: "Projetos", icon: FolderKanban, stage: 6, keywords: ["empresas", "tarefas"] },
  { href: "/memoria", label: "Memória", icon: Brain, stage: 7, keywords: ["notas", "ideias"] },
  { href: "/assistente", label: "Assistente", icon: Mic, stage: 8, keywords: ["cortex", "voz", "foco"] },
  { href: "/notificacoes", label: "Notificações", icon: Bell, stage: 9, keywords: ["alertas", "lembretes"] },
  { href: "/relatorios", label: "Relatórios", icon: FileBarChart, stage: 9, keywords: ["briefing", "semanal"] },
  { href: "/configuracoes", label: "Ajustes", icon: Settings, stage: 2, keywords: ["perfil", "sessões", "segurança"] },
];

export const isAvailable = (item: NavItem) => item.stage <= CURRENT_STAGE;

export function isActivePath(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
}

/** Itens da barra inferior do celular (o do meio é o assistente). */
export const MOBILE_NAV = ["/", "/financas", "/assistente", "/agenda", "/projetos"]; // Ajustes fica no topo, ao lado da busca
