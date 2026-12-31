"use client";

import { useCallback, useEffect, useState } from "react";
import { BarChart3, ClipboardList, CreditCard, FileText, KeyRound, LayoutDashboard, LayoutList, ListPlus, Lock, LogOut, Settings, Tag, Users, UtensilsCrossed } from "lucide-react";
import { api, ApiError } from "@/lib/admin-client";
import { fmtDate } from "@/lib/data";
import { useCatalog } from "@/components/Catalog";
import { AccessTab } from "./AccessTab";
import { PasswordInput } from "./PasswordInput";
import { AssinaturaTab, type Billing } from "./AssinaturaTab";
import { AdicionaisTab } from "./AdicionaisTab";
import { CatsTab } from "./CatsTab";
import { CrmTab, type CrmView } from "./CrmTab";
import { LojaTab } from "./LojaTab";
import { MenuTab } from "./MenuTab";
import { PromoTab } from "./PromoTab";

type Session = { configured: boolean; authenticated: boolean; user?: string };

export default function Admin() {
  const [sess, setSess] = useState<Session | null>(null);

  const load = useCallback(async () => {
    try {
      setSess(await api<Session>("/api/admin/session", "GET"));
    } catch {
      setSess({ configured: true, authenticated: false });
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- asks the server whether we are signed in
    void load();
  }, [load]);

  if (!sess) return <div className="adm"><p className="adm-note">Carregando…</p></div>;
  if (!sess.configured)
    return (
      <div className="adm adm-narrow">
        <div className="adm-card">
          <Lock size={28} />
          <h1>Área restrita</h1>
          <p className="adm-note">O acesso do administrador ainda não foi configurado. Na Vercel, cadastre as variáveis <b>ADMIN_USER</b> e <b>ADMIN_PASSWORD</b> e publique de novo.</p>
        </div>
      </div>
    );
  if (!sess.authenticated) return <Login onDone={load} />;
  return <Shell user={sess.user ?? ""} onSignedOut={load} />;
}

/* ------------------------------------------------------------------ login */
function Login({ onDone }: { onDone: () => void }) {
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await api("/api/admin/login", "POST", { user, password });
      setPassword("");
      onDone();
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : "Não foi possível entrar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="adm adm-narrow">
      <form className="adm-card" onSubmit={submit}>
        <Lock size={28} />
        <h1>Área restrita</h1>
        <p className="adm-note">Entre para gerenciar a loja.</p>
        <label className="adm-f"><span>Usuário</span><input autoComplete="username" value={user} onChange={(e) => setUser(e.target.value)} required /></label>
        <label className="adm-f"><span>Senha</span><PasswordInput autoComplete="current-password" value={password} onChange={setPassword} required /></label>
        {err && <p className="adm-err" role="alert">{err}</p>}
        <button className="btn btn-primary btn-lg btn-full" disabled={busy || !user || !password}>{busy ? "Entrando…" : "Entrar"}</button>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------- the areas */
const AREAS = [
  { id: "dashboard", label: "Dashboard", Icon: LayoutDashboard },
  { id: "pedidos", label: "Pedidos", Icon: ClipboardList },
  { id: "clientes", label: "Clientes", Icon: Users },
  { id: "produtos", label: "Produtos", Icon: UtensilsCrossed },
  { id: "categorias", label: "Categorias", Icon: LayoutList },
  { id: "adicionais", label: "Adicionais", Icon: ListPlus },
  { id: "promocoes", label: "Promoções", Icon: Tag },
  { id: "faturamento", label: "Faturamento", Icon: BarChart3 },
  { id: "relatorios", label: "Relatórios", Icon: FileText },
  { id: "configuracoes", label: "Configurações", Icon: Settings },
  { id: "assinatura", label: "Assinatura", Icon: CreditCard },
  { id: "acesso", label: "Acesso", Icon: KeyRound },
] as const;type Area = (typeof AREAS)[number]["id"];

function Shell({ user, onSignedOut }: { user: string; onSignedOut: () => void }) {
  const [area, setArea] = useState<Area>("dashboard");
  const catalog = useCatalog();
  const [manual, setManual] = useState<boolean | null>(null); // the owner's own open/closed switch
  const [closedMsg, setClosedMsg] = useState("");
  const [novos, setNovos] = useState(0);
  const [togglingShop, setTogglingShop] = useState(false);
  const [blocked, setBlocked] = useState(false); // subscription overdue: only the Assinatura tab
  const shown = blocked ? "assinatura" : area;
  const [freeUntil, setFreeUntil] = useState(""); // filled while the shop has not subscribed: shows the reminder
  const onBilling = useCallback((d: Billing) => {
    setBlocked(d.blocked);
    setFreeUntil(d.configured && !d.account.active ? d.plan.freeUntil : "");
  }, []);
  // whole days left, counted on the calendar in Palmas (UTC-3)
  const [now] = useState(() => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10));
  const daysLeft = freeUntil ? Math.round((Date.parse(freeUntil) - Date.parse(now)) / 86400_000) : 0;

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const d = await api<Billing>("/api/admin/subscription", "GET");
        if (live) onBilling(d);
      } catch {}
    })();
    return () => { live = false; };
  }, [onBilling]);

  // shop switch + number of new orders for the badge (checked again every 2 min)
  useEffect(() => {
    let live = true;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const d = await api<{ orders: { status: string }[] }>("/api/admin/orders", "GET");
        if (live) setNovos(d.orders.filter((o) => o.status === "novo").length);
      } catch {}
    };
    (async () => {
      try {
        const d = await api<{ open: boolean; closedMessage: string }>("/api/store", "GET");
        if (live) { setManual(d.open !== false); setClosedMsg(d.closedMessage || ""); }
      } catch {}
    })();
    void tick();
    const t = setInterval(tick, 120_000);
    return () => { live = false; clearInterval(t); };
  }, []);

  const toggleShop = async () => {
    if (manual === null || togglingShop) return;
    setTogglingShop(true);
    try {
      const d = await api<{ open: boolean; closedMessage: string }>("/api/admin/status", "PUT", { open: !manual, closedMessage: closedMsg });
      setManual(d.open);
      catalog.apply({ open: d.open, closedMessage: d.closedMessage });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onSignedOut();
    } finally {
      setTogglingShop(false);
    }
  };

  const signOut = async () => {
    try { await api("/api/admin/logout", "POST", {}); } catch {}
    onSignedOut();
  };

  return (
    <div className="adm">
      <header className="adm-top">
        <h1>Painel do administrador</h1>
        <div className="adm-top-r">
          {manual !== null && !blocked && (
            <button className={`shop-pill ${catalog.open ? "is-open" : "is-closed"}`} onClick={toggleShop} disabled={togglingShop} title="Toque para abrir ou fechar a loja" aria-label={manual ? "Fechar a loja" : "Abrir a loja"}>
              <i aria-hidden />
              {manual ? (catalog.open ? "Loja aberta" : "Fora do horário") : "Loja fechada"}
            </button>
          )}
          <button className="btn btn-ghost btn-sm" onClick={signOut}><LogOut size={16} /> <span>Sair</span></button>
        </div>
      </header>

      {freeUntil && !blocked && (
        <div className="adm-trial" role="status">
          <span>
            {daysLeft >= 0
              ? <><b>O teste grátis acaba dia {fmtDate(freeUntil)}</b> ({daysLeft === 0 ? "é hoje" : daysLeft === 1 ? "falta 1 dia" : `faltam ${daysLeft} dias`}). Faça a assinatura para continuar usando o painel.</>
              : <><b>O teste grátis acabou dia {fmtDate(freeUntil)}.</b> Faça a assinatura para o painel não ser bloqueado.</>}
          </span>
          {shown !== "assinatura" && <button className="btn btn-primary btn-sm" onClick={() => setArea("assinatura")}>Assinar agora</button>}
        </div>
      )}

      <nav className="adm-areas" aria-label="Áreas do painel">
        {AREAS.filter((a) => !blocked || a.id === "assinatura").map(({ id, label, Icon }) => (
          <button key={id} className={shown === id ? "on" : ""} aria-current={shown === id ? "page" : undefined} onClick={() => setArea(id)}>
            <Icon size={18} /> <span>{label}</span>{id === "pedidos" && novos > 0 ? <em className="dot">{novos}</em> : null}
          </button>
        ))}
      </nav>

      {(shown === "dashboard" || shown === "pedidos" || shown === "clientes" || shown === "faturamento" || shown === "relatorios") && <CrmTab key={shown} view={shown as CrmView} onSignedOut={onSignedOut} />}
      {shown === "produtos" && <MenuTab onSignedOut={onSignedOut} />}
      {shown === "adicionais" && <AdicionaisTab onSignedOut={onSignedOut} />}
      {shown === "categorias" && <CatsTab onSignedOut={onSignedOut} />}
      {shown === "promocoes" && <PromoTab onSignedOut={onSignedOut} />}
      {shown === "configuracoes" && <LojaTab onSignedOut={onSignedOut} />}
      {shown === "assinatura" && <AssinaturaTab onSignedOut={onSignedOut} onBilling={onBilling} />}
      {shown === "acesso" && <AccessTab user={user} onChanged={() => void 0} onSignedOut={onSignedOut} />}
    </div>
  );
}
