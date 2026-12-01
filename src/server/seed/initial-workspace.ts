import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";

/** Categorias padrão (podem ser renomeadas/arquivadas pelo usuário). */
export const DEFAULT_CATEGORIES = [
  { name: "Salário", kind: "INCOME", color: "#22c55e", icon: "briefcase" },
  { name: "Comissões", kind: "INCOME", color: "#10b981", icon: "badge-percent" },
  { name: "Vendas", kind: "INCOME", color: "#14b8a6", icon: "shopping-bag" },
  { name: "Rendimentos", kind: "INCOME", color: "#06b6d4", icon: "trending-up" },
  { name: "Outras receitas", kind: "INCOME", color: "#0ea5e9", icon: "plus-circle" },
  { name: "Moradia", kind: "EXPENSE", color: "#3b82f6", icon: "home" },
  { name: "Alimentação", kind: "EXPENSE", color: "#f59e0b", icon: "utensils" },
  { name: "Transporte", kind: "EXPENSE", color: "#8b5cf6", icon: "car" },
  { name: "Combustível", kind: "EXPENSE", color: "#a855f7", icon: "fuel" },
  { name: "Saúde", kind: "EXPENSE", color: "#ef4444", icon: "heart-pulse" },
  { name: "Educação", kind: "EXPENSE", color: "#0284c7", icon: "graduation-cap" },
  { name: "Lazer", kind: "EXPENSE", color: "#ec4899", icon: "party-popper" },
  { name: "Assinaturas", kind: "EXPENSE", color: "#6366f1", icon: "repeat" },
  { name: "Impostos e taxas", kind: "EXPENSE", color: "#f97316", icon: "landmark" },
  { name: "Projetos e empresas", kind: "EXPENSE", color: "#22d3ee", icon: "rocket" },
  { name: "Outras despesas", kind: "EXPENSE", color: "#64748b", icon: "circle-ellipsis" },
] as const;

/** Os 5 espaços pedidos. Só nomes e descrições: nenhum valor financeiro é criado. */
export const INITIAL_PROJECTS = [
  { name: "NutriDiet", slug: "nutridiet", category: "Produto digital", color: "#22c55e", icon: "salad", status: "PLANNING" },
  { name: "Radar Financeiro", slug: "radar-financeiro", category: "Produto digital", color: "#22d3ee", icon: "radar", status: "PLANNING" },
  { name: "Desenvolvimento de Aplicativos e Negócios Digitais", slug: "apps-e-negocios-digitais", category: "Negócios digitais", color: "#3b82f6", icon: "app-window", status: "PLANNING" },
  { name: "Projeto Sexta-Feira", slug: "projeto-sexta-feira", category: "Tecnologia", color: "#a855f7", icon: "bot", status: "PLANNING" },
  { name: "Novas Empresas e Ideias Futuras", slug: "novas-empresas-e-ideias", category: "Ideias", color: "#f59e0b", icon: "lightbulb", status: "IDEA" },
] as const;

type Tx = Pick<PrismaClient, "category" | "project" | "costCenter" | "user">;

/**
 * Prepara o espaço de um usuário novo. Idempotente: pode rodar várias vezes.
 * Chamado pelo evento `createUser` do Auth.js e pelo `prisma db seed`.
 */
export async function provisionUserWorkspace(tx: Tx, userId: string) {
  await tx.category.createMany({
    data: DEFAULT_CATEGORIES.map((c) => ({ ...c, userId, isSystem: true })),
    skipDuplicates: true,
  });

  await tx.costCenter.upsert({
    where: { userId_name: { userId, name: "Pessoal" } },
    create: { userId, name: "Pessoal", scope: "PERSONAL", color: "#60a5fa" },
    update: {},
  });

  for (const p of INITIAL_PROJECTS) {
    const project = await tx.project.upsert({
      where: { userId_slug: { userId, slug: p.slug } },
      create: { ...p, userId, isSeed: true, scope: "BUSINESS", description: `Espaço do projeto ${p.name}.` },
      update: {},
    });
    await tx.costCenter.upsert({
      where: { userId_name: { userId, name: p.name } },
      create: { userId, name: p.name, scope: "BUSINESS", color: p.color, projectId: project.id },
      update: {},
    });
  }

  await tx.user.update({ where: { id: userId }, data: { onboardedAt: new Date() } });
}
