/*
 * Monthly subscription of the site, charged through Asaas. The money goes to the account that owns ASAAS_API_KEY.
 * Nothing is stored here: the customer is found in Asaas by its externalReference, so there is no database to keep in sync.
 * The owner pays on Asaas' own page (Pix, boleto or card), so no card data ever passes through this site.
 */

/** Free up to freeUntil; then `value` a month for `months` charges, then `later` a month. */
export const PLAN = { value: 100, months: 6, later: 120, freeUntil: "2027-01-07", description: "Assinatura mensal do site Sabores do Sul" };
const REF = "sabores-do-sul";

export const asaasConfigured = () => !!process.env.ASAAS_API_KEY;
export const asaasSandbox = () => process.env.ASAAS_SANDBOX === "1";
const base = () => process.env.ASAAS_URL ?? (asaasSandbox() ? "https://api-sandbox.asaas.com/v3" : "https://api.asaas.com/v3");

/** A message from Asaas that is safe to show to the owner (e.g. "CPF inválido"). */
export class AsaasError extends Error {}

async function call<T>(path: string, body?: unknown, method?: "DELETE"): Promise<T> {
  const res = await fetch(base() + path, {
    method: method ?? (body ? "POST" : "GET"),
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
type Sub = { id: string; externalReference?: string; deleted?: boolean };
type Pay = { id: string; status: string; value: number; dueDate: string; invoiceUrl?: string; deleted?: boolean };

export type Payment = { id: string; status: string; value: number; dueDate: string; url: string };
/** active = a subscription is running; validUntil = the panel is paid for (or free) up to this day */
export type Account = { active: boolean; validUntil: string; next: Next | null; payments: Payment[] };
/** The next thing to pay; url is empty while Asaas has not issued that charge yet. */
export type Next = { dueDate: string; value: number; url: string; late: boolean };

const findCustomer = async () => (await call<List<Customer>>(`/customers?externalReference=${REF}`)).data.find((c) => !c.deleted);
/* the two phases are two subscriptions (the first one ends by itself after PLAN.months charges) */
const LATER = `${REF}-fase2`;
const findSubs = async (customer: string) => (await call<List<Sub>>(`/subscriptions?customer=${customer}&limit=100`)).data.filter((s) => !s.deleted);

const PAID = ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"];
const customerPayments = async (customer: string) => (await call<List<Pay>>(`/payments?customer=${customer}&limit=100`)).data.filter((p) => !p.deleted);

/** Each paid charge is good for one month from its due date; the free period counts too. */
const validUntil = (pays: Pay[]) => pays.filter((p) => PAID.includes(p.status)).map((p) => addMonths(p.dueDate, 1)).reduce((max, d) => (d > max ? d : max), PLAN.freeUntil);

/** The shop's subscription and charges. Paid charges stay after a cancellation. */
export async function getAccount(): Promise<Account> {
  const customer = await findCustomer();
  if (!customer) return { active: false, validUntil: PLAN.freeUntil, next: null, payments: [] };
  const [subs, pays] = await Promise.all([findSubs(customer.id), customerPayments(customer.id)]);
  const until = validUntil(pays);
  const link = (p: Pay) => (p.invoiceUrl?.startsWith("https://") ? p.invoiceUrl : "");
  const paidCount = pays.filter((p) => PAID.includes(p.status)).length;
  const open = pays.filter((p) => p.status === "OVERDUE" || p.status === "PENDING").sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
  // after a payment the next charge is one month later, even before Asaas issues it (the R$ 120 one exists in advance and must not jump the queue)
  const expected = paidCount && until > PLAN.freeUntil ? until : "";
  const next: Next | null = !subs.length
    ? null
    : open && (!expected || open.dueDate <= expected)
      ? { dueDate: open.dueDate, value: open.value, url: link(open), late: open.status === "OVERDUE" }
      : expected
        ? { dueDate: expected, value: pays.filter((p) => PAID.includes(p.status) && p.value === PLAN.value).length < PLAN.months ? PLAN.value : PLAN.later, url: "", late: false }
        : null;
  const payments = pays
    // future charges beyond the next one are not shown
    .filter((p) => PAID.includes(p.status) || p.status !== "PENDING" || (next !== null && p.dueDate <= next.dueDate))
    .sort((a, b) => b.dueDate.localeCompare(a.dueDate))
    .slice(0, 14)
    .map((p) => ({ id: p.id, status: p.status, value: p.value, dueDate: p.dueDate, url: link(p) }));
  return { active: subs.length > 0, validUntil: until, next, payments };
}

/** Ends the subscription in Asaas (which drops the charges still open). Not allowed while a charge is overdue. */
export async function cancel(): Promise<void> {
  const customer = await findCustomer();
  if (!customer) return;
  if ((await customerPayments(customer.id)).some((p) => p.status === "OVERDUE")) throw new AsaasError("Há uma cobrança vencida. Pague antes de cancelar a assinatura.");
  for (const s of await findSubs(customer.id)) await call(`/subscriptions/${s.id}`, undefined, "DELETE");
}
export type Payer = { name: string; cpfCnpj: string; email: string; phone: string };

/** Today's date in Palmas (UTC-3). */
const today = (plusDays = 0) => new Date(Date.now() - 3 * 3600_000 + plusDays * 86400_000).toISOString().slice(0, 10);

const addMonths = (date: string, n: number) => {
  const [y, m, d] = date.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
};

/** Creates the customer and both phases of the subscription; whatever already exists is not created again. */
export async function subscribe(payer: Payer): Promise<void> {
  let customer = await findCustomer();
  if (!customer) customer = await call<Customer>("/customers", { name: payer.name, cpfCnpj: payer.cpfCnpj, email: payer.email, mobilePhone: payer.phone || undefined, externalReference: REF });
  const [subs, pays] = await Promise.all([findSubs(customer.id), customerPayments(customer.id)]);
  // first charge: the day after what is already free or paid, or in 3 days if that has passed
  const covered = validUntil(pays);
  const dayAfter = covered === PLAN.freeUntil ? new Date(Date.parse(covered) + 86400_000).toISOString().slice(0, 10) : covered;
  const first = today(3) > dayAfter ? today(3) : dayAfter;
  // whoever cancels and comes back does not get the introductory months again
  const introLeft = Math.max(0, PLAN.months - pays.filter((p) => PAID.includes(p.status) && p.value === PLAN.value).length);
  const common = { customer: customer.id, billingType: "UNDEFINED", cycle: "MONTHLY" };
  if (introLeft && !subs.some((s) => s.externalReference === REF))
    await call("/subscriptions", { ...common, value: PLAN.value, nextDueDate: first, maxPayments: introLeft, description: PLAN.description, externalReference: REF });
  if (!subs.some((s) => s.externalReference === LATER))
    await call("/subscriptions", { ...common, value: PLAN.later, nextDueDate: addMonths(first, introLeft), description: PLAN.description, externalReference: LATER });
}
/* ----------------------------------------------------------------- panel lock */

/** Days a charge may stay unpaid after its due date before the panel locks (default 2). With 0, any overdue charge locks at once: handy to test in the sandbox. */
const graceDays = () => {
  const n = Number(process.env.ASAAS_CARENCIA ?? 2);
  return Number.isInteger(n) && n >= 0 ? n : 2;
};

let lock: { at: number; blocked: boolean } | null = null;

/** Forgets the last answer, so a payment just made unlocks the panel right away. */
export const recheckLock = () => { lock = null; };

/** True when a charge is overdue beyond the grace days, or the free period is over and nobody subscribed. If Asaas cannot be reached the panel stays open. */
export async function isBlocked(): Promise<boolean> {
  if (!asaasConfigured()) return false;
  // a locked answer is rechecked soon (the owner may have just paid), an open one can wait
  if (lock && Date.now() - lock.at < (lock.blocked ? 15_000 : 600_000)) return lock.blocked;
  try {
    const customer = await findCustomer();
    const overdue = customer ? (await call<List<Pay>>(`/payments?customer=${customer.id}&status=OVERDUE`)).data.filter((p) => !p.deleted) : [];
    const grace = graceDays();
    const daysSince = (date: string) => (Date.parse(today()) - Date.parse(date)) / 86400_000;
    const late = overdue.some((p) => grace === 0 || daysSince(p.dueDate) > grace);
    // after the free period (plus the grace days) the panel needs a subscription
    // what was already paid keeps the panel open even after a cancellation
    const missing = daysSince(PLAN.freeUntil) > grace && !(customer && (await findSubs(customer.id)).length) && daysSince(customer ? validUntil(await customerPayments(customer.id)) : PLAN.freeUntil) > grace;
    const blocked = late || missing;
    lock = { at: Date.now(), blocked };
    return blocked;
  } catch (e) {
    console.error("[assinatura]", e instanceof Error ? e.message : e);
    return false;
  }
}

/** For the panel's routes: the answer to give while the panel is locked, or null. */
export const locked = async () => ((await isBlocked()) ? Response.json({ error: "Painel bloqueado: a assinatura está atrasada. Pague na aba Assinatura." }, { status: 402 }) : null);