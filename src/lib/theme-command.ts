import type { ThemeMode } from "./theme-shared";

const strip = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const FILLER = new Set(("cortex ei oi ola por favor pode poderia voce agora pra para me ai obrigado obrigada se possivel quero queria gostaria vamos " +
  "de do da dos das o a os as um uma no na em e mude mudar muda troque trocar troca coloque colocar coloca ative ativar ativa deixe deixar deixa passe passar passa use usar " +
  "meu minha dessa desta esse este essa esta isso aqui tudo app aplicativo tela visual").split(" "));
const LIGHT_ON = new Set("acende acenda acender liga ligue ligar".split(" "));
const LIGHT_OFF = new Set("apaga apague apagar desliga desligue desligar".split(" "));
const WHAT = new Set("luz lampada modo tema aparencia cor cores".split(" "));
const SYSTEM = new Set("sistema automatico automatica auto aparelho dispositivo celular computador".split(" "));
const DARK = new Set("escuro escura noturno noite dark preto".split(" "));
const LIGHT = new Set("claro clara diurno dia light branco".split(" "));

/**
 * Entende pedidos de tema falados ou digitados ("Cortex, por favor, modo claro", "apaga a luz").
 * Só reconhece frases curtas que falam apenas da aparência; qualquer outra coisa segue para a IA
 * (por exemplo "acende a luz da sala" ou "o tema do projeto é escuro" não mudam o tema).
 */
export function parseThemeCommand(raw: string): ThemeMode | null {
  let t = strip(raw).replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!t || t.length > 80) return null;
  t = t.replace(/\b(bom dia|boa tarde|boa noite)\b/g, " ").replace(/\s+/g, " ").trim();
  const words = t.split(" ").filter((w) => w && !FILLER.has(w));
  if (!words.length) return null;

  const known = (w: string) => LIGHT_ON.has(w) || LIGHT_OFF.has(w) || WHAT.has(w) || SYSTEM.has(w) || DARK.has(w) || LIGHT.has(w);
  if (!words.every(known)) return null;

  const any = (set: Set<string>) => words.some((w) => set.has(w));
  const lamp = words.some((w) => w === "luz" || w === "lampada");
  if (lamp) return any(LIGHT_OFF) ? "dark" : any(LIGHT_ON) ? "light" : null;

  if (!words.some((w) => w === "modo" || w === "tema" || w === "aparencia" || w === "cor" || w === "cores")) return null;
  if (any(SYSTEM)) return "system";
  if (any(DARK)) return "dark";
  if (any(LIGHT)) return "light";
  return null;
}

/** O que o Cortex responde depois de trocar (só é dito depois que o tema realmente mudou). */
export function themeReply(mode: ThemeMode, applied: "light" | "dark"): string {
  if (mode === "system") return `Pronto. Agora o Cortex segue o tema do seu aparelho, que está ${applied === "dark" ? "escuro" : "claro"}.`;
  return mode === "light" ? "Pronto, modo claro ativado." : "Pronto, modo escuro ativado.";
}
