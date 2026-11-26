"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { api, getBusinessId, getToken, getRefreshToken, clearToken } from "../lib/api";

const items = [
  ["Overview", "/", "O"],
  ["Leads", "/leads", "L"],
  ["Customers", "/customers", "C"],
  ["Inbox", "/inbox", "I"],
  ["Suggestions", "/suggestions", "✦"],
  ["Products", "/products", "P"],
  ["Orders", "/orders", "R"],
  ["Promotions", "/promotions", "%"],
  ["Analytics", "/analytics", "G"],
  ["Settings", "/settings", "S"]
];

export function AppShell({ title, subtitle, action, children }: { title: string; subtitle: string; action?: ReactNode; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [openConversations, setOpenConversations] = useState<number | null>(null);
  const [ordersNeedingAction, setOrdersNeedingAction] = useState<number | null>(null);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [billingAlert, setBillingAlert] = useState<string | null>(null);
  useEffect(() => { if (!getToken()) router.replace("/login"); }, [router]);

  useEffect(() => {
    api.auth.me().then((me) => setIsPlatformAdmin(me.isPlatformAdmin)).catch(() => {});
  }, []);

  // non-blocking billing warning — never prevents using the rest of the dashboard, just surfaces that action is needed
  useEffect(() => {
    api.billing.subscription().then((sub) => {
      if (sub?.status === "PAYMENT_FAILED") setBillingAlert("Your last RelayShift subscription payment failed — we're retrying automatically. Update your payment method to avoid interruption.");
      else if (sub?.status === "PAST_DUE") setBillingAlert("Your RelayShift subscription payment is past due. Update your payment method soon to keep using RelayShift.");
      else if (sub?.status === "EXPIRED" || sub?.status === "SUSPENDED") setBillingAlert("Your RelayShift subscription is inactive — RelayShift's AI assistant has stopped replying to your customers. Reactivate it to resume.");
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const bizId = getBusinessId();
    if (!bizId) return;
    const load = () => api.businesses.stats(bizId).then((s) => {
      setOpenConversations(s.openConversations);
      setOrdersNeedingAction(s.ordersNeedingAction);
    }).catch(() => {});
    load();
    // poll so the sidebar badges stay in sync with new inbound conversations/orders without a manual refresh
    const interval = setInterval(load, 15000);
    return () => clearInterval(interval);
  }, []);

  async function logout() {
    const refreshToken = getRefreshToken();
    try { if (refreshToken) await api.auth.logout(refreshToken); } catch { /* best-effort — clear the local session regardless */ }
    clearToken();
    router.replace("/login");
  }

  return <main className="app-shell">
    <aside className="app-sidebar">
      <Link className="app-brand" href="/"><img src="/relayshift-logo.png" alt="RelayShift" width={640} height={142} /></Link>
      <p className="app-section-label">Workspace</p>
      <nav>{items.map(([label, href, mark]) => <Link key={href} href={href} className={`app-nav-link ${pathname === href ? "selected" : ""}`}><b>{mark}</b>{label}{label === "Inbox" && !!openConversations && <i>{openConversations}</i>}{label === "Orders" && !!ordersNeedingAction && <i>{ordersNeedingAction}</i>}</Link>)}
      {isPlatformAdmin && <Link href="/platform" className={`app-nav-link ${pathname === "/platform" ? "selected" : ""}`}><b>⚙</b>Platform</Link>}
      </nav>
      <div className="app-sidebar-footer"><div className="app-upgrade"><strong>AI sales agent</strong><small>Auto-reply is active</small></div><Link href="/settings" className="app-account"><span>PS</span><div><strong>Prajwal Studio</strong><small>Growth plan</small></div></Link><button className="app-logout" onClick={logout}>Log out</button></div>
    </aside>
    <section className="app-main"><header className="app-topbar"><span>Workspace / Prajwal Studio</span><div style={{ position: "relative" }}>
      <button aria-label="Help" onClick={() => setHelpOpen(o => !o)}>?</button>
      {helpOpen && <div style={{ position: "absolute", top: 30, right: 0, background: "#fff", border: "1px solid var(--border)", borderRadius: 8, boxShadow: "0 4px 16px rgba(0,0,0,0.1)", padding: "12px 16px", zIndex: 20, minWidth: 240, fontSize: 12 }}>
        <p style={{ margin: "0 0 6px" }}><strong>Contact Email:</strong> <a href="mailto:support@relayshift.in" style={{ color: "var(--purple)" }}>support@relayshift.in</a></p>
        <p style={{ margin: 0 }}><strong>Contact Number:</strong> 7406608539</p>
      </div>}
    </div></header><div className="screen-page">{billingAlert && <div className="billing-banner"><span>⚠ {billingAlert}</span><Link href="/settings">Manage billing →</Link></div>}<div className="screen-heading"><div><p>RelayShift command center</p><h1>{title}</h1><span>{subtitle}</span></div>{action}</div>{children}</div></section>
  </main>;
}

export function EmptyState({ title, copy, action }: { title: string; copy: string; action?: ReactNode }) {
  return <div className="empty-state"><div className="empty-mark">+</div><h2>{title}</h2><p>{copy}</p>{action}</div>;
}
