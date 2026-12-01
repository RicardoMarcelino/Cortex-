/** Pares de compromissos com horário que se sobrepõem (eventos de dia inteiro não contam). */
export function findOverlaps<T extends { id: string; start: Date; end: Date; allDay: boolean }>(items: T[]): [T, T][] {
  const timed = items.filter((i) => !i.allDay && i.end > i.start).sort((a, b) => a.start.getTime() - b.start.getTime());
  const out: [T, T][] = [];
  for (let i = 0; i < timed.length; i++) {
    for (let j = i + 1; j < timed.length && timed[j].start < timed[i].end; j++) out.push([timed[i], timed[j]]);
  }
  return out;
}

/** Distribui eventos sobrepostos em colunas para a grade de horários (como no Google Agenda). */
export function layoutColumns<T extends { start: Date; end: Date }>(items: T[]): (T & { col: number; cols: number })[] {
  const sorted = [...items].sort((a, b) => a.start.getTime() - b.start.getTime() || b.end.getTime() - a.end.getTime());
  const out: (T & { col: number; cols: number })[] = [];
  let group: (T & { col: number; cols: number })[] = []; let groupEnd = 0;
  const flush = () => { const n = Math.max(1, ...group.map((g) => g.col + 1)); group.forEach((g) => (g.cols = n)); out.push(...group); group = []; };
  for (const it of sorted) {
    if (group.length && it.start.getTime() >= groupEnd) flush();
    const used = new Set(group.filter((g) => g.end > it.start).map((g) => g.col));
    let col = 0; while (used.has(col)) col++;
    group.push({ ...it, col, cols: 1 }); groupEnd = Math.max(groupEnd, it.end.getTime());
  }
  if (group.length) flush();
  return out;
}
