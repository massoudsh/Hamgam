"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiClient } from "@/lib/apiClient";
import { formatNumber } from "@/lib/format";
import type { ChannelConnection, CriticalStockItem, DashboardKpis, OrderHubFilters as Filters, OrderHubRow, ReturnRequest, SalesReport as SalesReportData } from "@/lib/types";
import { useIssueInbox } from "@/lib/useIssueInbox";
import { IssueInbox } from "./IssueInbox";
import { ThemeControl } from "./ThemeControl";
import { ReturnRegistration } from "./ReturnRegistration";
import { SalesReport } from "./SalesReport";
import { ChannelConnections } from "./ChannelConnections";
import { ReturnHistory } from "./ReturnHistory";
import { CriticalStockAlerts } from "./CriticalStockAlerts";
import { KpiCards } from "./KpiCards";
import { OrderHubFilters } from "./OrderHubFilters";
import { OrderHubTable } from "./OrderHubTable";
import { OperationsWorkspace } from "./OperationsWorkspace";
import { OnboardingGuide } from "./OnboardingGuide";
import { SyncHealthPanel } from "./SyncHealthPanel";

const DEMO_SELLER_ID = "00000000-0000-0000-0000-000000000000";

const NAV_ITEMS = [
  { id: "dashboard", index: "۰۱", label: "داشبورد" },
  { id: "orders", index: "۰۲", label: "سفارش‌ها" },
  { id: "inventory", index: "۰۳", label: "موجودی" },
  { id: "channels", index: "۰۴", label: "کانال‌های فروش" },
  { id: "operations", index: "۰۵", label: "عملیات" },
  { id: "reports", index: "۰۶", label: "گزارش‌ها" },
  { id: "fix-today", index: "۰۷", label: "نیازمند رسیدگی" }
] as const;

type NavId = (typeof NAV_ITEMS)[number]["id"];

function isNavId(value: string): value is NavId {
  return NAV_ITEMS.some((item) => item.id === value);
}

export function Dashboard() {
  const client = useMemo(() => new ApiClient({ sellerId: DEMO_SELLER_ID }), []);
  const [filters, setFilters] = useState<Filters>({});
  const [kpis, setKpis] = useState<DashboardKpis | null>(null);
  const [orders, setOrders] = useState<OrderHubRow[]>([]);
  const { health, ...inbox } = useIssueInbox(client);
  const [criticalStock, setCriticalStock] = useState<CriticalStockItem[]>([]);
  const [returns, setReturns] = useState<ReturnRequest[]>([]);
  const [connections, setConnections] = useState<ChannelConnection[]>([]);
  const [salesReport, setSalesReport] = useState<SalesReportData>({ byChannel: [], byStatus: [] });
  const [isDemo, setIsDemo] = useState(client.isDemoMode);
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] = useState<NavId>("dashboard");

  // One parallel load for every dashboard section. Any section that fell back
  // to demo data flips the demo badge so the merchant always knows.
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      client.getDashboardKpis(),
      client.getCriticalStock(),
      client.getReturns(),
      client.getChannelConnections(),
      client.getSalesReport()
    ]).then(([kpiResult, stockResult, returnResult, connectionResult, reportResult]) => {
      if (cancelled) return;
      setKpis(kpiResult.data);
      setCriticalStock(stockResult.data);
      setReturns(returnResult.data);
      setConnections(connectionResult.data);
      setSalesReport(reportResult.data);
      if ([kpiResult, stockResult, returnResult, connectionResult, reportResult].some((r) => r.demo)) setIsDemo(true);
    });
    return () => {
      cancelled = true;
    };
  }, [client]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    client.getOrderHub(filters).then(({ data, demo }) => {
      if (cancelled) return;
      setOrders(data);
      if (demo) setIsDemo(true);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [client, filters]);

  // Highlight the sidebar link for the section currently in view / last clicked.
  useEffect(() => {
    const syncFromHash = () => {
      const hash = window.location.hash.slice(1);
      if (isNavId(hash)) setActiveSection(hash);
    };
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, []);

  const refreshOrders = useCallback(() => {
    client.getOrderHub(filters).then(({ data, demo }) => {
      setOrders(data);
      if (demo) setIsDemo(true);
    });
  }, [client, filters]);

  const refreshCriticalStock = useCallback(() => {
    client.getCriticalStock().then(({ data, demo }) => {
      setCriticalStock(data);
      if (demo) setIsDemo(true);
    });
  }, [client]);

  const refreshConnections = useCallback(() => {
    client.getChannelConnections().then(({ data, demo }) => {
      setConnections(data);
      if (demo) setIsDemo(true);
    });
  }, [client]);

  const refreshAfterSync = useCallback(() => {
    refreshConnections();
    refreshOrders();
    refreshCriticalStock();
    client.getDashboardKpis().then(({ data, demo }) => {
      setKpis(data);
      if (demo) setIsDemo(true);
    });
  }, [client, refreshConnections, refreshCriticalStock, refreshOrders]);

  const orderCountLabel = formatNumber(orders.length);

  return (
    <div dir="rtl" className="app-shell">
      <aside className="sidebar" aria-label="ناوبری اصلی">
        <div className="brand-mark" aria-label="همگام">ه</div>
        <div className="brand-copy">
          <strong>همگام</strong>
          <span>مدیریت هوشمند فروش</span>
        </div>
        <nav className="main-nav" aria-label="بخش‌های داشبورد">
          {NAV_ITEMS.map((item) => (
            <a
              key={item.id}
              className={`nav-item ${activeSection === item.id ? "nav-item-active" : ""}`}
              href={`#${item.id}`}
              aria-current={activeSection === item.id ? "location" : undefined}
              onClick={() => setActiveSection(item.id)}
            >
              <span className="nav-index" aria-hidden="true">{item.index}</span>
              {item.label}
              {item.id === "orders" && <span className="nav-count">{orderCountLabel}</span>}
            </a>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="avatar" aria-hidden="true">ف</div>
          <div><strong>فروشگاه شما</strong><span>پنل فروشنده</span></div>
        </div>
      </aside>

      <div className="workspace" id="dashboard">
        <header className="topbar">
          <div>
            <p className="eyebrow">نمای کلی کسب‌وکار</p>
            <h1>سلام، به همگام خوش آمدید</h1>
            <p className="header-subtitle">سفارش‌ها، موجودی و کانال‌های فروش‌تان را یک‌جا ببینید و کارهای امروز را سریع‌تر تمام کنید.</p>
          </div>
          <div className="topbar-actions">
            {isDemo && <span className="demo-badge" role="status" title="داده‌های واقعی در دسترس نیست؛ بخشی از اطلاعات نمایشی است.">حالت نمایشی</span>}
            <ThemeControl />
            <Link className="notification-button" href="/studio">آزمایشگاه فروش <span aria-hidden="true">↗</span></Link>
            <a className="notification-button" href="#orders">مشاهده سفارش‌ها <span aria-hidden="true">↙</span></a>
          </div>
        </header>

        <main className="dashboard-content" id="main-content" tabIndex={-1}>
          <div className="workspace-intro">
            <div><p className="eyebrow">فضای کاری فروشگاه</p><h2>همه‌چیز، هماهنگ.</h2></div>
            <p>سفارش‌ها، موجودی و کانال‌های فروش؛ در یک نگاه.</p>
          </div>
          <OnboardingGuide
            client={client}
            connections={connections}
            isDemo={isDemo}
            onRefresh={refreshAfterSync}
          />
          {kpis && <KpiCards kpis={kpis} />}

          <section className="order-hub" id="orders" aria-label="مرکز سفارش‌ها">
            <div className="section-heading">
              <div>
                <p className="eyebrow">مدیریت سفارش</p>
                <h2>آخرین سفارش‌ها</h2>
              </div>
              <span className="result-count">{orderCountLabel} سفارش</span>
            </div>
            <OrderHubFilters value={filters} onChange={setFilters} />
            {loading ? <div className="table-loading" role="status">در حال دریافت سفارش‌ها…</div> : <OrderHubTable orders={orders} />}
          </section>
          <IssueInbox {...inbox} />
          <SyncHealthPanel
            client={client}
            connections={connections}
            isDemo={isDemo}
            onRefresh={refreshAfterSync}
          />
          <OperationsWorkspace
            health={health}
            healthLoading={inbox.loading}
            client={client}
            orders={orders}
            isDemo={isDemo}
            onOrdersChanged={() => {
              refreshOrders();
              refreshCriticalStock();
            }}
          />
          <div className="dashboard-panels">
            <CriticalStockAlerts items={criticalStock} />
            <ChannelConnections connections={connections} />
            <SalesReport report={salesReport} />
            <ReturnRegistration
              client={client}
              orders={orders}
              isDemo={isDemo}
              onCreated={() => {
                client.getReturns().then(({ data, demo }) => {
                  setReturns(data);
                  if (demo) setIsDemo(true);
                });
                refreshOrders();
              }}
            />
            <ReturnHistory returns={returns} />
          </div>
        </main>
      </div>
    </div>
  );
}
