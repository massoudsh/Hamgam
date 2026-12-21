"use client";

import { useCallback, useEffect, useState } from "react";
import type { ApiClient } from "@/lib/apiClient";
import type {
  CustomerInsights,
  ListingHealthSummary,
  OrderHubRow,
  PurchaseOrder,
  ReplenishmentSuggestion,
  VelocityReport
} from "@/lib/types";
import { ReplenishmentPanel } from "./ReplenishmentPanel";
import { ListingHealthPanel } from "./ListingHealthPanel";
import { FulfillmentPanel } from "./FulfillmentPanel";
import { VelocityPanel } from "./VelocityPanel";
import { CustomersPanel } from "./CustomersPanel";

type TabKey = "replenishment" | "health" | "fulfillment" | "velocity" | "customers";

const TAB_ORDER: TabKey[] = ["replenishment", "health", "fulfillment", "velocity", "customers"];

interface OperationsWorkspaceProps {
  client: ApiClient;
  orders: OrderHubRow[];
  isDemo: boolean;
  health: ListingHealthSummary | null;
  healthLoading?: boolean;
  onOrdersChanged: () => void;
}
const EMPTY_VELOCITY: VelocityReport = { windowDays: 30, items: [] };
const EMPTY_CUSTOMERS: CustomerInsights = { totalCustomers: 0, repeatCustomers: 0, repeatRate: 0, topCustomers: [] };

export function OperationsWorkspace({ client, orders, isDemo, health, healthLoading, onOrdersChanged }: OperationsWorkspaceProps) {
  const [tab, setTab] = useState<TabKey>("replenishment");
  const [suggestions, setSuggestions] = useState<ReplenishmentSuggestion[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [velocity, setVelocity] = useState<VelocityReport>(EMPTY_VELOCITY);
  const [customers, setCustomers] = useState<CustomerInsights>(EMPTY_CUSTOMERS);

  const loadPurchasing = useCallback(() => {
    client.getReplenishmentSuggestions().then(({ data }) => setSuggestions(data));
    client.getPurchaseOrders().then(({ data }) => setPurchaseOrders(data));
  }, [client]);

  useEffect(() => {
    loadPurchasing();
  }, [loadPurchasing]);

  useEffect(() => {
    client.getVelocityReport().then(({ data }) => setVelocity(data));
    client.getCustomerInsights().then(({ data }) => setCustomers(data));
  }, [client]);

  const actionableOrders = orders.filter((order) => ["new", "processing", "shipped"].includes(order.status)).length;

  const tabs: Array<{ key: TabKey; label: string; badge?: number }> = [
    { key: "replenishment", label: "تأمین و خرید", badge: suggestions.length },
    { key: "health", label: "اختلاف کانال‌ها", badge: health ? health.withErrors + health.withWarnings : undefined },
    { key: "fulfillment", label: "تحویل سفارش", badge: actionableOrders },
    { key: "velocity", label: "سرعت فروش" },
    { key: "customers", label: "مشتریان" }
  ];

  return (
    <section className="operations" id="operations" aria-label="عملیات و رشد">
      <div className="section-heading">
        <div>
          <p className="eyebrow">عملیات روزانه</p>
          <h2>تأمین، تحویل و بینش فروش</h2>
        </div>
        <span className="section-hint">برای جابه‌جایی بین تب‌ها از کلیدهای جهت‌دار استفاده کنید.</span>
      </div>

      <div className="ops-tabs" role="tablist" aria-label="بخش‌های عملیاتی" aria-orientation="horizontal">
        {tabs.map((item, index) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            id={`tab-${item.key}`}
            aria-selected={tab === item.key}
            aria-controls={`panel-${item.key}`}
            tabIndex={tab === item.key ? 0 : -1}
            className={`ops-tab ${tab === item.key ? "ops-tab-active" : ""}`}
            onClick={() => setTab(item.key)}
            onKeyDown={(event) => {
              if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== "Home" && event.key !== "End") return;
              event.preventDefault();
              // RTL: ArrowLeft moves to the next tab, ArrowRight to the previous one.
              const nextIndex =
                event.key === "Home" ? 0 :
                event.key === "End" ? TAB_ORDER.length - 1 :
                event.key === "ArrowLeft" ? (index + 1) % TAB_ORDER.length :
                (index - 1 + TAB_ORDER.length) % TAB_ORDER.length;
              const nextKey = TAB_ORDER[nextIndex];
              setTab(nextKey);
              document.getElementById(`tab-${nextKey}`)?.focus();
            }}
          >
            {item.label}
            {item.badge ? <span className="ops-tab-badge">{item.badge.toLocaleString("fa-IR")}</span> : null}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} tabIndex={0} className="ops-tabpanel">
        {tab === "replenishment" && (
          <ReplenishmentPanel
            client={client}
            suggestions={suggestions}
            purchaseOrders={purchaseOrders}
            isDemo={isDemo}
            onRefresh={loadPurchasing}
          />
        )}
        {tab === "health" && (healthLoading
          ? <p className="panel-empty" role="status">در حال دریافت گزارش آگهی‌ها…</p>
          : health ? <ListingHealthPanel health={health} /> : <p className="panel-empty">گزارش آگهی‌ها در دسترس نیست.</p>)}
        {tab === "fulfillment" && (
          <FulfillmentPanel client={client} orders={orders} isDemo={isDemo} onUpdated={onOrdersChanged} />
        )}
        {tab === "velocity" && <VelocityPanel report={velocity} />}
        {tab === "customers" && <CustomersPanel insights={customers} />}
      </div>
    </section>
  );
}
