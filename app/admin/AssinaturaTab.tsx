"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink, RefreshCw } from "lucide-react";
import { api, ApiError } from "@/lib/admin-client";
import { fmt, fmtDate } from "@/lib/data";
import type { Account } from "@/lib/server/asaas";

export type Billing = State;
type State = { configured: boolean; sandbox: boolean; plan: { value: number; months: number; later: number; freeUntil: string }; account: Account; blocked: boolean };

const PAID = ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"];
const LABEL: Record<string, string> = { PENDING: "Aguardando pagamento", OVERDUE: "Vencida", RECEIVED: "Paga", CONFIRMED: "Paga", RECEIVED_IN_CASH: "Paga", REFUNDED: "Estornada" };

/** The site's own monthly subscription (R$ 100), paid on Asaas' page. */
export function AssinaturaTab({ onSignedOut, onBilling }: { onSignedOut: () => void; onBilling: (state: State) => void }) {
  const [s, setS] = useState<State | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ name: "", cpfCnpj: "", email: "", phone: "" });

  useEffect(() => {
    if (s) onBilling(s);
  }, [s, onBilling]);

  const fail = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) onSignedOut();
    else setErr(e instanceof Error ? e.message : "Não foi possível falar com o servidor.");
  }, [onSignedOut]);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      setS(await api<State>("/api/admin/subscription", "GET"));
      setErr("");
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }, [fail]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the subscription when the tab opens
    void load();
  }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      setS(await api<State>("/api/admin/subscription", "POST", f));
    } catch (x) {
      fail(x);
    } finally {
      setBusy(false);
    }
  };

  const acc = s?.account;
  const sub = acc?.active ? acc : null;
  const pl = s?.plan;
  const price = pl ? `Grátis até ${fmtDate(pl.freeUntil)}. Depois, ${fmt(pl.value)} por mês durante ${pl.months} meses e ${fmt(pl.later)} por mês a partir daí.` : "";
  const next = sub?.next;
  const late = !!next?.late;

  const stop = async () => {
    if (!window.confirm(`Cancelar a assinatura? As cobranças em aberto são removidas e o painel continua liberado até ${fmtDate(acc!.validUntil)}. Depois disso ele é bloqueado.`)) return;
    setBusy(true);
    setErr("");
    try {
      setS(await api<State>("/api/admin/subscription", "DELETE"));
    } catch (x) {
      fail(x);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="adm-pane">
      <p className="adm-note">Assinatura mensal do seu site. {price} O pagamento é feito na página segura do Asaas, por Pix, boleto ou cartão.</p>
      {s?.sandbox && <p className="adm-note"><b>Modo de teste:</b> nenhuma cobrança é real.</p>}
      {err && <p className="adm-err" role="alert">{err}</p>}
      {!s && !err && <p className="adm-note">Carregando…</p>}
      {s?.blocked && (
        <section className="adm-card">
          <h2>Painel bloqueado</h2>
          <p className="adm-note">O período grátis terminou sem assinatura, ou há uma cobrança vencida além do prazo de carência. Assine ou pague abaixo e toque em “Atualizar situação”. O site e os pedidos dos clientes continuam funcionando.</p>
          {!sub && <button className="btn btn-outline btn-sm" disabled={busy} onClick={load}><RefreshCw size={15} className={busy ? "spin" : ""} /> <span>Atualizar situação</span></button>}
        </section>
      )}
      {s && !s.configured && (
        <section className="adm-card">
          <h2>Cobrança ainda não ativada</h2>
          <p className="adm-note">Falta cadastrar a variável <b>ASAAS_API_KEY</b> na Vercel e publicar de novo.</p>
        </section>
      )}

      {s?.configured && sub && (
        <>
          <section className="adm-card">
            <h2 className={`sub-state${late ? " late" : ""}`}>{late ? "● Assinatura com pagamento atrasado" : "● Assinatura ativa"}</h2>
            <p className="adm-note">Próximo vencimento: <b>{next ? `${fmtDate(next.dueDate)} (${fmt(next.value)})` : "nenhuma fatura em aberto"}</b></p>
            <p className="adm-note">Válido até: <b>{fmtDate(sub.validUntil)}</b></p>
            {next?.url && <a className="btn btn-primary btn-md" href={next.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} /> <span>Pagar {fmt(next.value)} (vence {fmtDate(next.dueDate)})</span></a>}
            {next && !next.url && <p className="adm-note">O botão de pagamento aparece aqui quando o Asaas emitir essa fatura, antes do vencimento.</p>}
            <div><button className="btn btn-ghost btn-sm" disabled={busy} onClick={load}><RefreshCw size={15} className={busy ? "spin" : ""} /> <span>Atualizar situação</span></button> <button className="btn btn-ghost btn-sm adm-del" disabled={busy} onClick={stop}>Cancelar assinatura</button></div>
          </section>
          <section className="adm-card">
            <h2>Cobranças</h2>
            {sub.payments.length === 0 && <p className="adm-note">A primeira cobrança está sendo gerada. Toque em “Atualizar situação” em alguns instantes.</p>}
            {sub.payments.map((p) => (
              <p key={p.id} className="adm-note">
                <b>{fmtDate(p.dueDate)}</b> · {fmt(p.value)} · {LABEL[p.status] ?? p.status}
                {p.url && <> · <a href={p.url} target="_blank" rel="noopener noreferrer">{PAID.includes(p.status) ? "Ver comprovante" : "Abrir cobrança"}</a></>}
              </p>
            ))}
          </section>
        </>
      )}

      {s?.configured && !sub && (
        <form className="adm-card" onSubmit={submit}>
          <h2>Assinar</h2>
          <p className="adm-note">{acc!.payments.some((p) => PAID.includes(p.status)) ? "Assinatura cancelada. " : ""}Painel liberado até: <b>{fmtDate(acc!.validUntil)}</b></p>
          <label className="adm-f"><span>Nome ou razão social</span><input value={f.name} maxLength={100} required onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <div className="adm-two">
            <label className="adm-f"><span>CPF ou CNPJ</span><input inputMode="numeric" value={f.cpfCnpj} maxLength={18} required onChange={(e) => setF({ ...f, cpfCnpj: e.target.value })} /></label>
            <label className="adm-f"><span>Telefone (opcional)</span><input inputMode="tel" value={f.phone} maxLength={20} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
          </div>
          <label className="adm-f"><span>E-mail para receber as cobranças</span><input type="email" value={f.email} maxLength={100} required onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
          <p className="adm-note">Nada é cobrado no período grátis: a primeira cobrança vence depois dele (ou em 3 dias, se já tiver terminado) e as próximas todo mês. Esses dados são enviados ao Asaas para emitir a cobrança.</p>
          <button className="btn btn-primary btn-md" disabled={busy}>{busy ? "Criando…" : "Assinar"}</button>
        </form>
      )}
    </div>
  );
}
