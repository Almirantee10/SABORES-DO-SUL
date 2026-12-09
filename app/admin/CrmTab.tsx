"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Columns3, Download, Pencil, Trash2, XCircle, FileSpreadsheet, FileText, List, MapPin, MessageCircle, RefreshCw, Repeat, Search } from "lucide-react";
import { useCatalog } from "@/components/Catalog";
import { downloadXlsx, printReport } from "@/lib/report";
import { fmt, fmtDate } from "@/lib/data";
import { api, ApiError } from "@/lib/admin-client";
import { todayStr } from "@/lib/promo";
import { STATUS, payState, grossOf, discountOf, custKey, byCustomer, byDay, byItem, counts, CSV, downloadCsv, orderDay, payLabel, statusLabel, summary, tally, type Order, type OrderStatus } from "@/lib/orders";
import { BarChart, Donut, HBars } from "./charts";
import { OrderEditor } from "./OrderEditor";

export type CrmView = "dashboard" | "pedidos" | "clientes" | "faturamento" | "relatorios";
const PERIODS = [
  { id: "hoje", label: "Hoje" },
  { id: "7", label: "7 dias" },
  { id: "30", label: "30 dias" },
  { id: "mes", label: "Este mês" },
  { id: "tudo", label: "Tudo" },
  { id: "custom", label: "Personalizado" },
] as const;

const dayBack = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return orderDay(d.toISOString());
};
const short = (iso: string) => iso.slice(8, 10) + "/" + iso.slice(5, 7);
const stamp = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const num = (id: string) => "#" + id.slice(8).toUpperCase();
const digits = (s: string) => s.replace(/\D/g, "");

export function CrmTab({ view, onSignedOut }: { view: CrmView; onSignedOut: () => void }) {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [configured, setConfigured] = useState(true);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["id"]>("30");

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const d = await api<{ configured: boolean; orders: Order[] }>("/api/admin/orders", "GET");
      setConfigured(d.configured);
      setOrders(d.orders);
      setErr("");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onSignedOut();
      else setErr(e instanceof Error ? e.message : "Não foi possível carregar os pedidos.");
    } finally {
      setBusy(false);
    }
  }, [onSignedOut]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the orders when the screen opens
    void load();
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 120_000);
    return () => clearInterval(t);
  }, [load]);

  const [cFrom, setCFrom] = useState("");
  const [cTo, setCTo] = useState("");

  const [from, to] = useMemo(() => {
    const today = todayStr();
    if (period === "custom") {
      const a = cFrom || cTo || today;
      const b = cTo || cFrom || today;
      return a <= b ? [a, b] : [b, a]; // inverted dates are swapped, not rejected
    }
    if (period === "hoje") return [today, today];
    if (period === "7") return [dayBack(6), today];
    if (period === "30") return [dayBack(29), today];
    if (period === "mes") return [today.slice(0, 8) + "01", today];
    const first = (orders ?? []).reduce((m, o) => (orderDay(o.createdAt) < m ? orderDay(o.createdAt) : m), today);
    return [first, today];
  }, [period, orders, cFrom, cTo]);

  // editing a date switches to "Personalizado", starting from the range being shown
  const pickFrom = (v: string) => {
    if (period !== "custom") setCTo(to);
    setCFrom(v);
    setPeriod("custom");
  };
  const pickTo = (v: string) => {
    if (period !== "custom") setCFrom(from);
    setCTo(v);
    setPeriod("custom");
  };

  const inPeriod = useMemo(() => (orders ?? []).filter((o) => orderDay(o.createdAt) >= from && orderDay(o.createdAt) <= to), [orders, from, to]);

  const [exporting, setExporting] = useState(false);
  const exportExcel = async () => {
    setExporting(true);
    setErr("");
    try {
      await downloadXlsx(inPeriod, from, to);
    } catch {
      setErr("Não foi possível gerar o Excel. Tente de novo.");
    } finally {
      setExporting(false);
    }
  };
  const exportPdf = () => {
    if (!printReport(inPeriod, from, to)) setErr("O navegador bloqueou a janela do PDF. Permita pop-ups para este site e tente de novo.");
    else setErr("");
  };

  const setStatus = async (id: string, status: OrderStatus) => {
    const before = orders;
    setOrders((cur) => (cur ? cur.map((o) => (o.id === id ? { ...o, status } : o)) : cur));
    try {
      await api("/api/admin/orders", "PUT", { id, status });
    } catch (e) {
      setOrders(before);
      if (e instanceof ApiError && e.status === 401) onSignedOut();
      else setErr(e instanceof Error ? e.message : "Não foi possível mudar a situação.");
    }
  };

  const setPay = async (id: string, payStatus: "pendente" | "pago") => {
    const before = orders;
    setOrders((cur) => (cur ? cur.map((o) => (o.id === id ? { ...o, payStatus } : o)) : cur));
    try {
      await api("/api/admin/orders", "PUT", { id, payStatus });
    } catch (e) {
      setOrders(before);
      if (e instanceof ApiError && e.status === 401) onSignedOut();
      else setErr(e instanceof Error ? e.message : "Não foi possível mudar o pagamento.");
    }
  };

  const [editing, setEditing] = useState<Order | null>(null);
  const remove = async (o: Order) => {
    if (!window.confirm(`Excluir de vez o pedido ${num(o.id)} de ${o.name}? Isso não pode ser desfeito e ele sai do faturamento e do histórico.`)) return;
    try {
      await api("/api/admin/orders", "DELETE", { id: o.id });
      setOrders((cur) => (cur ? cur.filter((x) => x.id !== o.id) : cur));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onSignedOut();
      else setErr(e instanceof Error ? e.message : "Não foi possível excluir o pedido.");
    }
  };
  const cancel = (o: Order) => {
    if (window.confirm(`Marcar o pedido ${num(o.id)} de ${o.name} como cancelado? Ele continua no histórico, mas não conta no faturamento.`)) void setStatus(o.id, "cancelado");
  };

  const repeat = async (id: string) => {
    try {
      await api("/api/admin/orders", "POST", { repeat: id });
      await load();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onSignedOut();
      else setErr(e instanceof Error ? e.message : "Não foi possível repetir o pedido.");
    }
  };

  if (!configured)
    return (
      <div className="adm-pane">
        <div className="adm-card">
          <h2>Registro de pedidos ainda não ativado</h2>
          <p className="adm-note">Falta cadastrar a variável <b>ORDERS_KEY</b> na Vercel (uma senha longa que protege os dados dos clientes) e publicar de novo. Depois disso, cada pedido enviado pelo site aparece aqui.</p>
        </div>
      </div>
    );

  const s = summary(inPeriod);

  return (
    <div className="adm-pane">
      {view !== "dashboard" && (
        <div className="crm-bar">
          <div className="crm-period">
            <select value={period} onChange={(e) => setPeriod(e.target.value as typeof period)} aria-label="Período">
              {PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
            <label className="crm-date"><span>De</span><input type="date" value={from} max={todayStr()} onChange={(e) => e.target.value && pickFrom(e.target.value)} /></label>
            <label className="crm-date"><span>Até</span><input type="date" value={to} max={todayStr()} onChange={(e) => e.target.value && pickTo(e.target.value)} /></label>
            <button className="btn btn-ghost btn-sm" onClick={load} disabled={busy} aria-label="Atualizar"><RefreshCw size={15} className={busy ? "spin" : ""} /> <span>Atualizar</span></button>
          </div>
        </div>
      )}
      {view === "dashboard" && (
        <div className="crm-bar"><button className="btn btn-ghost btn-sm" onClick={load} disabled={busy} aria-label="Atualizar"><RefreshCw size={15} className={busy ? "spin" : ""} /> <span>Atualizar</span></button></div>
      )}
      {view !== "dashboard" && <p className="adm-note">{period === "tudo" ? "Todo o histórico" : `${fmtDate(from)} até ${fmtDate(to)}`} · {inPeriod.length} pedido(s) no período</p>}
      {err && <p className="adm-err" role="alert">{err}</p>}
      {orders === null ? <p className="adm-note">Carregando pedidos…</p> : null}

      {orders !== null && view === "relatorios" && (
        <section className="adm-card export" aria-label="Exportar relatório">
          <div>
            <h2>Exportar relatório</h2>
            <p className="adm-note">Leva o período escolhido acima: resumo, vendas por dia, pedidos, clientes e itens.</p>
          </div>
          <div className="crm-actions">
            <button className="btn btn-primary btn-sm" disabled={exporting || inPeriod.length === 0} onClick={exportExcel}><FileSpreadsheet size={16} /> <span>{exporting ? "Gerando…" : "Excel (.xlsx)"}</span></button>
            <button className="btn btn-outline btn-sm" disabled={inPeriod.length === 0} onClick={exportPdf}><FileText size={16} /> <span>PDF</span></button>
            <button className="btn btn-ghost btn-sm" disabled={inPeriod.length === 0} onClick={() => downloadCsv("pedidos", CSV.pedidos(inPeriod))}><Download size={16} /> <span>CSV</span></button>
          </div>
          {inPeriod.length === 0 && <p className="adm-note">Sem pedidos no período escolhido.</p>}
        </section>
      )}

      {editing && <OrderEditor order={editing} onClose={() => setEditing(null)} onSignedOut={onSignedOut} onSaved={() => { setEditing(null); void load(); }} />}
      {orders !== null && view === "dashboard" && <Dashboard orders={orders} />}
      {orders !== null && view === "faturamento" && <><Quick orders={orders} /><Resumo orders={inPeriod} from={from} to={to} s={s} /></>}
      {orders !== null && view === "relatorios" && <><Itens orders={inPeriod} /><Vendas orders={inPeriod} /></>}      {orders !== null && view === "pedidos" && <Pedidos orders={inPeriod} onStatus={setStatus} onPay={setPay} onRepeat={repeat} onEdit={setEditing} onDelete={remove} onCancel={cancel} />}
      {orders !== null && view === "clientes" && <Clientes orders={inPeriod} />}
    </div>
  );
}

/* ------------------------------------------------------------------ resumo */
function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="kpi">
      <small>{label}</small>
      <b>{value}</b>
      {hint ? <em>{hint}</em> : null}
    </div>
  );
}

function Resumo({ orders, from, to, s }: { orders: Order[]; from: string; to: string; s: ReturnType<typeof summary> }) {
  const days = byDay(orders, from, to);
  const { byId, cats } = useCatalog();
  const live = orders.filter((o) => o.status !== "cancelado");
  const items = byItem(live);
  // revenue per category (a product that no longer exists counts as "Outros")
  const rev: Record<string, number> = {};
  for (const o of live) for (const i of o.items) {
    const c = cats.find((x) => x.id === byId[i.pid]?.cat)?.title ?? "Outros";
    rev[c] = (rev[c] ?? 0) + i.qty * i.price;
  }
  const byCat = Object.entries(rev).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }));
  return (
    <>
      <div className="kpis">
        <Kpi label="Faturamento" value={fmt(s.revenue)} />
        <Kpi label="Pedidos" value={String(s.orders)} hint={s.cancelled ? `${s.cancelled} cancelado(s)` : undefined} />
        <Kpi label="Recebido (pago)" value={fmt(s.received)} />
        <Kpi label="A receber" value={fmt(s.toReceive)} />
        <Kpi label="Ticket médio" value={fmt(s.ticket)} />
        <Kpi label="Clientes" value={String(s.customers)} />
        <Kpi label="Unidades" value={String(s.units)} />
      </div>
      <section className="adm-card">
        <h2>Faturamento por dia</h2>
        <BarChart data={days.map((d) => ({ label: short(d.day), value: d.revenue, sub: `${d.orders} pedido(s)` }))} />
      </section>
      <div className="adm-grid2">
        <section className="adm-card"><h2>Itens mais vendidos</h2><HBars data={byItem(orders).slice(0, 8).map((i) => ({ label: i.name, value: i.revenue, sub: `${i.qty} un.` }))} /></section>
        <section className="adm-card"><h2>Itens menos vendidos</h2><HBars data={[...items].reverse().slice(0, 8).map((i) => ({ label: i.name, value: i.revenue, sub: `${i.qty} un.` }))} /></section>
        <section className="adm-card"><h2>Receita por categoria</h2><HBars data={byCat} /></section>
        <section className="adm-card"><h2>Situação dos pedidos</h2><Donut data={tally(orders, (o) => statusLabel(o.status))} /></section>
        <section className="adm-card"><h2>Retirada ou entrega</h2><Donut data={tally(orders, (o) => (o.delivery === "entrega" ? "Entrega" : "Retirada"))} /></section>
        <section className="adm-card"><h2>Forma de pagamento</h2><Donut data={tally(orders, (o) => payLabel(o.pay))} /></section>
      </div>
    </>
  );
}

/* ----------------------------------------------------------------- pedidos */
function Pedidos({ orders, onStatus, onPay, onRepeat, onEdit, onDelete, onCancel }: { orders: Order[]; onStatus: (id: string, s: OrderStatus) => void; onPay: (id: string, p: "pendente" | "pago") => void; onRepeat: (id: string) => void; onEdit: (o: Order) => void; onDelete: (o: Order) => void; onCancel: (o: Order) => void }) {
  const [status, setStatus] = useState<OrderStatus | "todos">("todos");
  const [q, setQ] = useState("");
  const [board, setBoard] = useState(false);
  const list = orders.filter((o) => (status === "todos" || o.status === status) && (!q.trim() || (o.name + " " + o.phone + " " + o.id).toLowerCase().includes(q.trim().toLowerCase())));
  return (
    <>
      <div className="crm-filters">
        <div className="chips">
          <button className={status === "todos" ? "on" : ""} onClick={() => setStatus("todos")}>Todos <em>{orders.length}</em></button>
          {STATUS.map((st) => (
            <button key={st.id} className={status === st.id ? "on" : ""} onClick={() => setStatus(st.id)}>{st.label} <em>{orders.filter((o) => o.status === st.id).length}</em></button>
          ))}
        </div>
        <label className="search"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar nome, telefone ou nº" aria-label="Buscar pedido" /></label>
      </div>
      <div className="status-totals" aria-label="Total por situação">
        {STATUS.map((st) => {
          const mine = list.filter((o) => o.status === st.id);
          return (
            <button key={st.id} type="button" className={`stot st-${st.id}${status === st.id ? " on" : ""}`} onClick={() => setStatus(status === st.id ? "todos" : st.id)} aria-pressed={status === st.id}>
              <small>{st.label} · {mine.length} pedido(s)</small>
              <b>{fmt(mine.reduce((a, o) => a + o.total, 0))}</b>
            </button>
          );
        })}
      </div>
      <div className="crm-actions">
        <div className="adm-seg" role="group" aria-label="Forma de exibir">
          <button className={!board ? "on open" : ""} onClick={() => setBoard(false)}><List size={15} /> Lista</button>
          <button className={board ? "on open" : ""} onClick={() => setBoard(true)}><Columns3 size={15} /> Kanban</button>
        </div>
        <button className="btn btn-outline btn-sm" onClick={() => downloadCsv("pedidos", CSV.pedidos(list))}><Download size={15} /> <span>Exportar pedidos</span></button>
        <button className="btn btn-outline btn-sm" onClick={() => downloadCsv("pedidos-itens", CSV.linhas(list))}><Download size={15} /> <span>Exportar itens dos pedidos</span></button>
      </div>
      {list.length === 0 && <p className="adm-note">Nenhum pedido neste filtro.</p>}
      {board && list.length > 0 && (
        <div className="kanban">
          {STATUS.map((st) => {
            const col = list.filter((o) => o.status === st.id);
            return (
              <section key={st.id} className={`kan-col st-${st.id}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/plain"); const dropped = orders.find((x) => x.id === id); if (dropped && dropped.status !== st.id) onStatus(id, st.id); }}>
                <h3>{st.label} <em>{col.length}</em></h3>
                {col.length === 0 && <p className="adm-note">Vazio</p>}
                {col.map((o) => (
                  <article key={o.id} className="kan-card" draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", o.id)}>
                    <header><b>{num(o.id)}</b><strong>{fmt(o.total)}</strong></header>
                    <p className="kan-who">{o.name}</p>
                    <p className="kan-sub">{o.delivery === "entrega" ? "Entrega" : "Retirada"} · {fmtDate(o.date)} {o.time}</p>
                    {o.status !== "cancelado" && <button className={`paybtn${o.payStatus === "pago" ? " paid" : ""}`} aria-pressed={o.payStatus === "pago"} onClick={() => onPay(o.id, o.payStatus === "pago" ? "pendente" : "pago")}>{o.payStatus === "pago" ? "✓ Pago" : "A receber"}</button>}
                    <p className="kan-items">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</p>
                    <footer>
                      <button className="iconbtn iconbtn-ghost" aria-label="Editar pedido" onClick={() => onEdit(o)}><Pencil size={16} /></button>
                      <button className="iconbtn iconbtn-ghost" aria-label="Voltar etapa" disabled={st.id !== "concluido"} onClick={() => onStatus(o.id, "novo")}><ChevronLeft size={18} /></button>
                      {o.phone && <a className="iconbtn iconbtn-ghost" aria-label="Chamar no WhatsApp" href={`https://wa.me/55${digits(o.phone)}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} /></a>}
                      <button className="iconbtn iconbtn-ghost" aria-label="Avançar etapa" disabled={st.id !== "novo"} onClick={() => onStatus(o.id, "concluido")}><ChevronRight size={18} /></button>
                    </footer>
                  </article>
                ))}
              </section>
            );
          })}
        </div>
      )}
      {!board && list.map((o) => (
        <article key={o.id} className={`ord st-${o.status}`}>
          <header>
            <div><b>{num(o.id)}</b><small>{stamp(o.createdAt)}</small></div>
            <select value={o.status} onChange={(e) => onStatus(o.id, e.target.value as OrderStatus)} aria-label={`Situação do pedido ${num(o.id)}`}>
              {STATUS.map((st) => <option key={st.id} value={st.id}>{st.label}</option>)}
            </select>
            <strong>{fmt(o.total)}</strong>
            {o.status !== "cancelado" && (
              <button className={`paybtn${o.payStatus === "pago" ? " paid" : ""}`} aria-pressed={o.payStatus === "pago"} title="Marcar como pago ou a receber" onClick={() => onPay(o.id, o.payStatus === "pago" ? "pendente" : "pago")}>{o.payStatus === "pago" ? "✓ Pago" : "A receber"}</button>
            )}
          </header>
          <div className="ord-who">
            <b>{o.name}</b>
            {o.phone ? <a href={`https://wa.me/55${digits(o.phone)}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={14} /> {o.phone}</a> : <small>sem telefone</small>}
          </div>
          <p className="ord-when">{o.delivery === "entrega" ? "Entrega" : "Retirada"} em {fmtDate(o.date)} às {o.time} · {payLabel(o.pay)} · {payState(o)}{o.troco ? ` (troco ${o.troco})` : ""}</p>
          {(o.address || o.mapLink) && (
            <p className="ord-addr"><MapPin size={14} /> {o.address || "Localização no mapa"} {o.mapLink && <a href={o.mapLink} target="_blank" rel="noopener noreferrer">Abrir mapa</a>}</p>
          )}
          <ul>
            {o.items.map((i, k) => (
              <li key={k}><b>{i.qty}×</b> {i.name}{i.size ? ` · ${i.size}` : ""}{i.pct ? ` · promo -${i.pct}%` : ""}{i.flavors.length ? <small> — {i.flavors.join(", ")}</small> : null}{i.extras?.length ? <small> — adicionais: {i.extras.map((e) => e.name).join(", ")}</small> : null}{i.obs ? <small> — obs.: {i.obs}</small> : null}<span>{fmt(i.qty * i.price)}</span></li>
            ))}
          </ul>
          {o.notes && <p className="ord-note">Obs. do pedido: {o.notes}</p>}
          <div className="ord-foot">
            <button className="btn btn-outline btn-sm" onClick={() => onEdit(o)}><Pencil size={15} /> <span>Editar</span></button>
            {o.status !== "cancelado" && <button className="btn btn-ghost btn-sm" onClick={() => onCancel(o)}><XCircle size={15} /> <span>Cancelar</span></button>}
            <button className="btn btn-ghost btn-sm adm-del" onClick={() => onDelete(o)}><Trash2 size={15} /> <span>Excluir</span></button>
            <button className="btn btn-ghost btn-sm" onClick={() => { if (window.confirm(`Repetir o pedido ${num(o.id)} de ${o.name}? Um novo pedido igual será criado como Novo.`)) onRepeat(o.id); }}><Repeat size={15} /> <span>Repetir pedido</span></button>
          </div>
        </article>
      ))}
    </>
  );
}

/* ---------------------------------------------------------------- clientes */
function Clientes({ orders }: { orders: Order[] }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const all = useMemo(() => byCustomer(orders), [orders]);
  const [sort, setSort] = useState<"gasto" | "pedidos" | "recente">("gasto");
  const list = all
    .filter((c) => !q.trim() || (c.name + " " + c.phone).toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => (sort === "pedidos" ? b.orders - a.orders : sort === "recente" ? b.last.localeCompare(a.last) : b.total - a.total));
  return (
    <>
      <div className="crm-filters">
        <label className="search"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar cliente" aria-label="Buscar cliente" /></label>
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Ordenar clientes">
          <option value="gasto">Quem mais gastou</option>
          <option value="pedidos">Mais pedidos (frequentes)</option>
          <option value="recente">Compra mais recente</option>
        </select>
        <button className="btn btn-outline btn-sm" onClick={() => downloadCsv("clientes", CSV.clientes(list))}><Download size={15} /> <span>Exportar clientes</span></button>
      </div>
      <p className="adm-note">{list.length} cliente(s). Toque em um cliente para ver o histórico.</p>
      {list.map((c) => {
        const mine = orders.filter((o) => custKey(o) === c.key).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        return (
          <section key={c.key} className={`cust${open === c.key ? " open" : ""}`}>
            <button className="cust-head" onClick={() => setOpen(open === c.key ? null : c.key)} aria-expanded={open === c.key}>
              <div><b>{c.name}{c.orders >= 5 ? <span className="adm-tag-freq">Frequente</span> : null}</b><small>{c.phone}</small></div>
              <div className="cust-nums"><span>{c.orders} pedido(s)</span><span>ticket {fmt(c.ticket)}</span><strong>{fmt(c.total)}</strong></div>
            </button>
            {open === c.key && (
              <div className="cust-body">
                <p className="adm-note">Cliente desde {stamp(c.first)} · último pedido {stamp(c.last)}</p>
                <div className="adm-grid2">
                  <div><h3>Mais pedidos</h3><HBars unit="count" data={c.items.slice(0, 6).map((i) => ({ label: i.name, value: i.qty }))} /></div>
                  <div>
                    <h3>Histórico</h3>
                    <ul className="hist">
                      {mine.map((o) => <li key={o.id}><span>{stamp(o.createdAt)} · {num(o.id)} · {statusLabel(o.status)}</span><b>{fmt(o.total)}</b><small>{o.items.map((i) => `${i.qty}x ${i.name}`).join(", ")}</small></li>)}
                    </ul>
                  </div>
                </div>
                <a className="btn btn-outline btn-sm" href={`https://wa.me/55${c.key}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={15} /> <span>Chamar no WhatsApp</span></a>
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}

/* ------------------------------------------------------------------- itens */
function Itens({ orders }: { orders: Order[] }) {
  const [sel, setSel] = useState<string | null>(null);
  const items = useMemo(() => byItem(orders), [orders]);
  const total = items.reduce((a, i) => a + i.revenue, 0);
  const hist = sel ? orders.filter((o) => counts(o) && o.items.some((i) => i.name === sel)) : [];
  return (
    <>
      <div className="crm-actions"><button className="btn btn-outline btn-sm" onClick={() => downloadCsv("itens-vendidos", CSV.itens(items))}><Download size={15} /> <span>Exportar itens vendidos</span></button></div>
      <section className="adm-card"><h2>Faturamento por item</h2><HBars data={items.slice(0, 12).map((i) => ({ label: i.name, value: i.revenue, sub: `${i.qty} un. em ${i.orders} pedido(s)` }))} /></section>
      <section className="adm-card">
        <h2>Todos os itens</h2>
        <p className="adm-note">Toque em um item para ver quem comprou.</p>
        <div className="tbl">
          {items.map((i) => (
            <button key={i.name} className={sel === i.name ? "on" : ""} onClick={() => setSel(sel === i.name ? null : i.name)}>
              <span>{i.name}</span><span>{i.qty} un.</span><span>{total ? Math.round((i.revenue / total) * 100) : 0}%</span><b>{fmt(i.revenue)}</b>
            </button>
          ))}
          {items.length === 0 && <p className="adm-note">Sem vendas no período.</p>}
        </div>
      </section>
      {sel && (
        <section className="adm-card">
          <h2>Histórico de “{sel}”</h2>
          <ul className="hist">
            {hist.map((o) => {
              const line = o.items.filter((i) => i.name === sel);
              return <li key={o.id}><span>{stamp(o.createdAt)} · {o.name}</span><b>{line.reduce((a, i) => a + i.qty, 0)} un.</b><small>{num(o.id)} · {statusLabel(o.status)}</small></li>;
            })}
          </ul>
        </section>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- dashboard */
function Dashboard({ orders }: { orders: Order[] }) {
  const { open, cats, byId } = useCatalog();
  const today = todayStr();
  const mine = orders.filter((o) => orderDay(o.createdAt) === today);
  const s = summary(mine);
  const active = orders.filter((o) => o.status === "novo").length;
  const done = mine.filter((o) => o.status === "concluido").length;
  const first = new Map<string, string>();
  for (const o of [...orders].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) if (!first.has(custKey(o))) first.set(custKey(o), orderDay(o.createdAt));
  const fresh = [...new Set(mine.filter(counts).map(custKey))].filter((k) => first.get(k) === today).length;
  const rev: Record<string, number> = {};
  for (const o of mine.filter(counts)) for (const i of o.items) {
    const c = cats.find((x) => x.id === byId[i.pid]?.cat)?.title ?? "Outros";
    rev[c] = (rev[c] ?? 0) + i.qty * i.price;
  }
  const novos = orders.filter((o) => o.status === "novo").slice(0, 5);
  return (
    <>
      <div className="kpis">
        <div className="kpi"><small>Loja</small><b style={{ color: open ? "#8fe0a0" : "#e08a7f" }}>{open ? "● Aberta" : "● Fechada"}</b></div>
        <Kpi label="Pedidos hoje" value={String(s.orders)} hint={s.cancelled ? `${s.cancelled} cancelado(s)` : undefined} />
        <Kpi label="Em andamento" value={String(active)} hint="pedidos novos, ainda não concluídos" />
        <Kpi label="Concluídos hoje" value={String(done)} />
        <Kpi label="Faturamento do dia" value={fmt(s.revenue)} />
        <Kpi label="Ticket médio" value={fmt(s.ticket)} />
        <Kpi label="Clientes novos hoje" value={String(fresh)} />
      </div>
      <div className="adm-grid2">
        <section className="adm-card"><h2>Mais vendidos hoje</h2><HBars data={byItem(mine).slice(0, 6).map((i) => ({ label: i.name, value: i.revenue, sub: `${i.qty} un.` }))} /></section>
        <section className="adm-card"><h2>Pedidos de hoje por situação</h2><Donut data={tally(mine, (o) => statusLabel(o.status))} /></section>
      </div>
      <section className="adm-card">
        <h2>Pedidos novos aguardando</h2>
        {novos.length === 0 && <p className="adm-note">Nenhum pedido novo no momento.</p>}
        {novos.map((o) => (
          <p key={o.id} className="adm-note"><b>{num(o.id)}</b> · {o.name} · {fmt(o.total)} · {stamp(o.createdAt)}</p>
        ))}
        <p className="adm-note">Abra a aba Pedidos para mudar a situação.</p>
      </section>
    </>
  );
}

/* ----------------------------------------------- faturamento: dia, semana, mês */
function Quick({ orders }: { orders: Order[] }) {
  const today = todayStr();
  const range = (from: string) => summary(orders.filter((o) => orderDay(o.createdAt) >= from && orderDay(o.createdAt) <= today));
  const d = range(today), w = range(dayBack(6)), m = range(today.slice(0, 8) + "01");
  return (
    <div className="kpis">
      <Kpi label="Faturamento de hoje" value={fmt(d.revenue)} hint={`${d.orders} pedido(s)`} />
      <Kpi label="Últimos 7 dias" value={fmt(w.revenue)} hint={`${w.orders} pedido(s)`} />
      <Kpi label="Este mês" value={fmt(m.revenue)} hint={`${m.orders} pedido(s)`} />
    </div>
  );
}

/* ----------------------------------------------------- histórico de vendas */
function Vendas({ orders }: { orders: Order[] }) {
  return (
    <section className="adm-card">
      <div className="adm-cat">
        <h2>Histórico de vendas</h2>
        <button className="btn btn-outline btn-sm" disabled={!orders.length} onClick={() => downloadCsv("vendas", CSV.vendas(orders))}><Download size={15} /> <span>Exportar vendas</span></button>
      </div>
      {orders.length === 0 && <p className="adm-note">Sem vendas no período.</p>}
      {orders.length > 0 && (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Pedido</th><th>Data</th><th>Cliente</th><th>Produtos</th><th>Valor</th><th>Desc.</th><th>Taxa</th><th>Total</th><th>Pagamento</th><th>Situação</th></tr></thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} className={o.status === "cancelado" ? "off" : ""}>
                  <td>{num(o.id)}</td>
                  <td>{stamp(o.createdAt)}</td>
                  <td>{o.name}</td>
                  <td>{o.items.map((i) => `${i.qty}× ${i.name}${i.extras?.length ? " +" + i.extras.map((e) => e.name).join(", ") : ""}`).join("; ")}</td>
                  <td>{fmt(grossOf(o))}</td>
                  <td>{discountOf(o) ? "-" + fmt(discountOf(o)) : "–"}</td>
                  <td>{o.fee ? fmt(o.fee) : "–"}</td>
                  <td><b>{fmt(o.total)}</b></td>
                  <td>{payLabel(o.pay)} · {payState(o)}</td>
                  <td>{statusLabel(o.status)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}