export const dynamic = "force-dynamic";

/** Endereço de API que não existe: responde em JSON (e não com a página 404 em HTML). */
const naoEncontrado = () => Response.json({ erro: "rota não encontrada" }, { status: 404 });
export const GET = naoEncontrado;
export const POST = naoEncontrado;
export const PUT = naoEncontrado;
export const PATCH = naoEncontrado;
export const DELETE = naoEncontrado;
