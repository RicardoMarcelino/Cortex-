"use server";

import { z } from "zod";
import { AuthError } from "next-auth";
import { signIn, authMethods } from "@/auth";

export type LoginState = { error?: string };

function safeRedirect(v: FormDataEntryValue | null) {
  const s = typeof v === "string" ? v : "/";
  return s.startsWith("/") && !s.startsWith("//") ? s : "/";
}

export async function signInWithGoogle(form: FormData) {
  if (!authMethods.google) return;
  await signIn("google", { redirectTo: safeRedirect(form.get("voltar")) });
}

export async function signInWithEmail(_: LoginState, form: FormData): Promise<LoginState> {
  if (!authMethods.email) return { error: "Login por e-mail não está configurado." };
  const email = z.string().trim().toLowerCase().email().safeParse(form.get("email"));
  if (!email.success) return { error: "Digite um e-mail válido." };
  try {
    await signIn("resend", { email: email.data, redirectTo: safeRedirect(form.get("voltar")) });
  } catch (e) {
    if (e instanceof AuthError) return { error: "Não foi possível enviar o link agora. Tente de novo em instantes." };
    throw e; // o redirect para /entrar/verificar passa por aqui
  }
  return {};
}
