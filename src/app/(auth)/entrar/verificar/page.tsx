import Link from "next/link";
import { MailCheck } from "lucide-react";

export const metadata = { title: "Verifique seu e-mail" };

export default function Verificar() {
  return (
    <div className="text-center">
      <MailCheck className="mx-auto size-10 text-neon" />
      <h1 className="mt-4 text-xl font-semibold text-white">Confira seu e-mail</h1>
      <p className="mt-2 text-sm text-slate-400">Enviamos um link de acesso. Ele vale por 15 minutos e só pode ser usado uma vez.</p>
      <Link href="/entrar" className="mt-6 inline-block text-sm text-neon hover:underline">Voltar</Link>
    </div>
  );
}
