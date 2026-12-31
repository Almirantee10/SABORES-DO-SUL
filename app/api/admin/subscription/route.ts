import { connection } from "next/server";
import { isAdmin, sameOrigin } from "@/lib/server/auth";
import { AsaasError, PLAN, asaasConfigured, asaasSandbox, cancel, getAccount, isBlocked, recheckLock, subscribe } from "@/lib/server/asaas";

const state = async () => {
  recheckLock();
  return { configured: true, sandbox: asaasSandbox(), plan: PLAN, account: await getAccount(), blocked: await isBlocked() };
};

/** Admin: how the site subscription stands. */
export async function GET() {
  await connection();
  if (!(await isAdmin())) return Response.json({ error: "Entre novamente." }, { status: 401 });
  if (!asaasConfigured()) return Response.json({ configured: false, sandbox: false, plan: PLAN, account: { active: false, validUntil: PLAN.freeUntil, next: null, payments: [] }, blocked: false });
  try {
    return Response.json(await state(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[assinatura]", e instanceof Error ? e.message : e);
    return Response.json({ error: "Não foi possível consultar o Asaas. Tente de novo." }, { status: 502 });
  }
}

/** Admin: starts the monthly subscription. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "pedido não permitido" }, { status: 403 });
  if (!(await isAdmin())) return Response.json({ error: "Entre novamente." }, { status: 401 });
  if (!asaasConfigured()) return Response.json({ error: "A cobrança ainda não foi configurada." }, { status: 503 });

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "dados inválidos" }, { status: 400 });
  }
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const name = str(body.name, 100);
  const cpfCnpj = str(body.cpfCnpj, 30).replace(/\D/g, "");
  const email = str(body.email, 100);
  const phone = str(body.phone, 30).replace(/\D/g, "");
  if (name.length < 3) return Response.json({ error: "Informe o nome ou a razão social." }, { status: 400 });
  if (cpfCnpj.length !== 11 && cpfCnpj.length !== 14) return Response.json({ error: "Informe um CPF (11 números) ou CNPJ (14 números)." }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Response.json({ error: "Informe um e-mail válido." }, { status: 400 });
  if (phone && !/^\d{10,11}$/.test(phone)) return Response.json({ error: "Telefone com DDD, ou deixe em branco." }, { status: 400 });

  try {
    await subscribe({ name, cpfCnpj, email, phone });
    return Response.json(await state());
  } catch (e) {
    if (e instanceof AsaasError) return Response.json({ error: e.message }, { status: 400 });
    console.error("[assinatura]", e instanceof Error ? e.message : e);
    return Response.json({ error: "Não foi possível criar a assinatura. Tente de novo." }, { status: 502 });
  }
}

/** Admin: cancels the subscription. */
export async function DELETE(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "pedido não permitido" }, { status: 403 });
  if (!(await isAdmin())) return Response.json({ error: "Entre novamente." }, { status: 401 });
  if (!asaasConfigured()) return Response.json({ error: "A cobrança ainda não foi configurada." }, { status: 503 });
  try {
    await cancel();
    return Response.json(await state());
  } catch (e) {
    if (e instanceof AsaasError) return Response.json({ error: e.message }, { status: 400 });
    console.error("[assinatura]", e instanceof Error ? e.message : e);
    return Response.json({ error: "Não foi possível cancelar. Tente de novo." }, { status: 502 });
  }
}