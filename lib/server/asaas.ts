/*
 * Monthly subscription of the site, charged through Asaas. The money goes to the account that owns ASAAS_API_KEY.
 * Nothing is stored here: the customer is found in Asaas by its externalReference, so there is no database to keep in sync.
 * The owner pays on Asaas' own page (Pix, boleto or card), so no card data ever passes through this site.
 */

export const PLAN = { value: 100, description: "Assinatura mensal do site Sabores do Sul" };
const REF = "sabores-do-sul";

export const asaasConfigured = () => !!process.env.ASAAS_API_KEY;
export const asaasSandbox = () => process.env.ASAAS_SANDBOX === "1";
const base = () => process.env.ASAAS_URL ?? (asaasSandbox() ? "https://api-sandbox.asaas.com/v3" : "https://api.asaas.com/v3");

/** A message from Asaas that is safe to show to the owner (e.g. "CPF inválido"). */
export class AsaasError extends Error {}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(base() + path, {
    method: body ? "POST" : "GET",
    headers: { access_token: process.env.ASAAS_API_KEY as string, "User-Agent": "sabores-do-sul-site", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 400) {
    const j = (await res.json().catch(() => ({}))) as { errors?: { description?: string }[] };
    throw new AsaasError(j.errors?.[0]?.description ?? "O Asaas recusou os dados.");
  }
  if (!res.ok) throw new Error(`Asaas ${res.status} em ${path.split("?")[0]}`);
  return (await res.json()) as T;
}

type List<T> = { data: T[] };
type Customer = { id: string; deleted?: boolean };
type Sub = { id: string; status: string; value: number; nextDueDate: string; deleted?: boolean };
type Pay = { id: string; status: string; value: number; dueDate: string; invoiceUrl?: string; deleted?: boolean };

export type Payment = { id: string; status: string; value: number; dueDate: string; url: string };
export type Subscription = { active: boolean; value: number; nextDueDate: string; payments: Payment[] };

const findCustomer = async () => (await call<List<Customer>>(`/customers?externalReference=${REF}`)).data.find((c) => !c.deleted);
const findSub = async (customer: string) => (await call<List<Sub>>(`/subscriptions?customer=${customer}`)).data.find((s) => !s.deleted && s.status === "ACTIVE");

/** The running subscription with its charges, or null when the shop has not subscribed. */
export async function getSubscription(): Promise<Subscription | null> {
  const customer = await findCustomer();
  const sub = customer && (await findSub(customer.id));
  if (!sub) return null;
  const pays = (await call<List<Pay>>(`/subscriptions/${sub.id}/payments`)).data
    .filter((p) => !p.deleted)
    .sort((a, b) => b.dueDate.localeCompare(a.dueDate))
    .slice(0, 12)
    .map((p) => ({ id: p.id, status: p.status, value: p.value, dueDate: p.dueDate, url: p.invoiceUrl?.startsWith("https://") ? p.invoiceUrl : "" }));
  return { active: true, value: sub.value, nextDueDate: sub.nextDueDate, payments: pays };
}

export type Payer = { name: string; cpfCnpj: string; email: string; phone: string };

/** Creates the customer and the R$ 100 monthly subscription; if one is already running, nothing new is created. */
export async function subscribe(payer: Payer): Promise<void> {
  let customer = await findCustomer();
  if (!customer) customer = await call<Customer>("/customers", { name: payer.name, cpfCnpj: payer.cpfCnpj, email: payer.email, mobilePhone: payer.phone || undefined, externalReference: REF });
  if (await findSub(customer.id)) return;
  // first charge is due in 3 days (date in Palmas, UTC-3)
  const nextDueDate = new Date(Date.now() - 3 * 3600_000 + 3 * 86400_000).toISOString().slice(0, 10);
  await call("/subscriptions", { customer: customer.id, billingType: "UNDEFINED", value: PLAN.value, nextDueDate, cycle: "MONTHLY", description: PLAN.description, externalReference: REF });
}
