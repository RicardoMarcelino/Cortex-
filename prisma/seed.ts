// Seed: garante categorias padrão, centros de custo e os 5 espaços iniciais
// para todos os usuários existentes. Não cria nenhum dado financeiro.
// Rodar com: npx prisma db seed
import "dotenv/config";
import { db } from "../src/server/db";
import { provisionUserWorkspace } from "../src/server/seed/initial-workspace";

async function main() {
  const users = await db.user.findMany({ select: { id: true, email: true } });
  if (users.length === 0) {
    console.log("Nenhum usuário ainda. Os espaços iniciais serão criados no primeiro login.");
    return;
  }
  for (const u of users) {
    await db.$transaction((tx) => provisionUserWorkspace(tx, u.id));
    console.log(`Espaço preparado para ${u.email ?? u.id}`);
  }
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => db.$disconnect());
