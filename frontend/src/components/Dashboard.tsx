"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ApiClient } from "@/lib/apiClient";
import type { ChannelConnection, CriticalStockItem, DashboardKpis, OrderHubFilters as Filters, OrderHubRow, ReturnRequest, SalesReport as SalesReportData, SyncConnectionError } from "@/lib/types";
import { ThemeControl } from "./ThemeControl";
import { ReturnRegistration } from "./ReturnRegistration";
import { SalesReport } from "./SalesReport";
import { ChannelConnections } from "./ChannelConnections";
import { ReturnHistory } from "./ReturnHistory";
import { CriticalStockAlerts } from "./CriticalStockAlerts";
import { SyncConnectionErrors } from "./SyncConnectionErrors";
import { KpiCards } from "./KpiCards";
import { OrderHubFilters } from "./OrderHubFilters";
import { OrderHubTable } from "./OrderHubTable";
import { OperationsWorkspace } from "./OperationsWorkspace";

const DEMO_SELLER_ID = "00000000-0000-0000-0000-000000000000";

export function Dashboard() {
  const client = useMemo(() => new ApiClient({ sellerId: DEMO_SELLER_ID }), []);
  const [filters, setFilters] = useState<Filters>({});
  const [kpis, setKpis] = useState<DashboardKpis | null>(null);
  const [orders, setOrders] = useState<OrderHubRow[]>([]);
  const [connectionErrors, setConnectionErrors] = useState<SyncConnectionError[]>([]);
  const [criticalStock, setCriticalStock] = useState<CriticalStockItem[]>([]);
  const [returns, setReturns] = useState<ReturnRequest[]>([]);
  const [connections, setConnections] = useState<ChannelConnection[]>([]);
  const [salesReport, setSalesReport] = useState<SalesReportData>({ byChannel: [], byStatus: [] });
  const [isDemo, setIsDemo] = useState(client.isDemoMode);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    client.getDashboardKpis().then(({ data, demo }) => {
      if (cancelled) return;
      setKpis(data);
      setIsDemo(demo);
    });
    return () => {
      cancelled = true;
    };
  }, [client]);

  useEffect(() => {
    let cancelled = false;
    client.getSyncConnectionErrors().then(({ data, demo }) => {
      if (cancelled) return;
      setConnectionErrors(data);
      setIsDemo((prev) => prev || demo);
    });
    return () => {
      cancelled = true;
    };
  }, [client]);
  useEffect(() => {
    let cancelled = false;
    client.getCriticalStock().then(({ data, demo }) => {
      if (cancelled) return;
      setCriticalStock(data);
      setIsDemo((prev) => prev || demo);
    });
    return () => {
      cancelled = true;
    };
  }, [client]);

  useEffect(() => {
    let cancelled = false;
    client.getReturns().then(({ data, demo }) => {
      if (cancelled) return;
      setReturns(data);
      setIsDemo((prev) => prev || demo);
    });
    return () => {
      cancelled = true;
    };
  }, [client]);

  useEffect(() => {
    let cancelled = false;
    client.getChannelConnections().then(({ data, demo }) => {
      if (cancelled) return;
      setConnections(data);
      setIsDemo((prev) => prev || demo);
    });
    return () => {
      cancelled = true;
    };
  }, [client]);

  useEffect(() => {
    let cancelled = false;
    client.getSalesReport().then(({ data, demo }) => {
      if (cancelled) return;
      setSalesReport(data);
      setIsDemo((prev) => prev || demo);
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
      setIsDemo((prev) => prev || demo);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [client, filters]);

  return (
    <div dir="rtl" className="app-shell">
      <aside className="sidebar" aria-label="ناوبری اصلی">
        <div className="brand-mark" aria-label="همگام">ه</div>
        <div className="brand-copy">
          <strong>همگام</strong>
          <span>مدیریت هوشمند فروش</span>
        </div>
        <nav className="main-nav">
          <a className="nav-item nav-item-active" href="#dashboard"><span className="nav-index" aria-hidden="true">۰۱</span>داشبورد</a>
          <a className="nav-item" href="#orders"><span className="nav-index" aria-hidden="true">۰۲</span>سفارش‌ها <span className="nav-count">{orders.length.toLocaleString("fa-IR")}</span></a>
          <a className="nav-item" href="#inventory"><span className="nav-index" aria-hidden="true">۰۳</span>موجودی</a>
          <a className="nav-item" href="#channels"><span className="nav-index" aria-hidden="true">۰۴</span>کانال‌های فروش</a>
          <a className="nav-item" href="#operations"><span className="nav-index" aria-hidden="true">۰۵</span>عملیات</a>
          <a className="nav-item" href="#reports"><span className="nav-index" aria-hidden="true">۰۶</span>گزارش‌ها</a>
        </nav>
        <div className="sidebar-footer">
          <div className="avatar">ف</div>
          <div><strong>فروشگاه شما</strong><span>پنل فروشنده</span></div>
        </div>
      </aside>

      <div className="workspace" id="dashboard">
        <header className="topbar">
          <div>
            <p className="eyebrow">نمای کلی کسب‌وکار</p>
            <h1>سلام، خوش آمدید</h1>
            <p className="header-subtitle">وضعیت فروش و موجودی خود را یک‌جا دنبال کنید.</p>
          </div>
          <div className="topbar-actions">
            {isDemo && <span className="demo-badge" role="status">حالت نمایشی</span>}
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
          {kpis && <KpiCards kpis={kpis} />}

          <section className="order-hub" id="orders" aria-label="مرکز سفارش‌ها">
            <div className="section-heading">
              <div>
                <p className="eyebrow">مدیریت سفارش</p>
                <h2>آخرین سفارش‌ها</h2>
              </div>
              <span className="result-count">{orders.length.toLocaleString("fa-IR")} سفارش</span>
            </div>
            <OrderHubFilters value={filters} onChange={setFilters} />
            {loading ? <div className="table-loading" role="status">در حال دریافت سفارش‌ها…</div> : <OrderHubTable orders={orders} />}
          </section>
          <OperationsWorkspace
            client={client}
            orders={orders}
            isDemo={isDemo}
            onOrdersChanged={() => {
              client.getOrderHub(filters).then(({ data }) => setOrders(data));
              client.getCriticalStock().then(({ data }) => setCriticalStock(data));
            }}
          />
          <div className="dashboard-panels">
            <CriticalStockAlerts items={criticalStock} />
            <ChannelConnections connections={connections} />
            <SyncConnectionErrors errors={connectionErrors} />
            <SalesReport report={salesReport} />
            <ReturnRegistration
              client={client}
              orders={orders}
              isDemo={isDemo}
              onCreated={() => {
                client.getReturns().then(({ data }) => setReturns(data));
                client.getOrderHub(filters).then(({ data }) => setOrders(data));
              }}
            />
            <ReturnHistory returns={returns} />
          </div>
        </main>
      </div>
    </div>
  );
}
