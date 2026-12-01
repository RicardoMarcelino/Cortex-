import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { dbForUser } from "@/server/db";
import { Sidebar } from "@/components/shell/sidebar";
import { MobileHeader, MobileNav } from "@/components/shell/mobile-nav";
import { CommandPalette } from "@/components/shell/command-palette";
import { AssistantPanel } from "@/components/assistant/assistant-panel";
import { displayName, firstName } from "@/lib/names";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/entrar");
  const userId = session.user.id;

  const [jar, projects] = await Promise.all([
    cookies(),
    dbForUser(userId).project.findMany({ where: { deletedAt: null }, select: { slug: true, name: true, color: true }, orderBy: { createdAt: "asc" } }),
  ]);
  const name = displayName(session.user.name, session.user.email);

  return (
    <div className="relative z-10 flex min-h-dvh">
      <Sidebar initialCollapsed={jar.get("cortex-sidebar")?.value === "collapsed"} userName={name} userImage={session.user.image ?? null} />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileHeader />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-10 lg:pt-10">{children}</main>
      </div>
      <AssistantPanel initialOpen={jar.get("cortex-assistant")?.value !== "0"} firstName={firstName(name)} />
      <MobileNav />
      <CommandPalette projects={projects} />
    </div>
  );
}
