import type {
  ChannelConnection,
  CriticalStockItem,
  CustomerInsights,
  DashboardKpis,
  FulfillmentStatus,
  ListingHealthSummary,
  OrderHubFilters,
  OrderHubRow,
  PurchaseOrder,
  ReplenishmentSuggestion,
  ReturnableOrderItem,
  ReturnRequest,
  SalesReport,
  SyncConnectionError,
  VelocityReport
} from "./types";
import {
  demoKpis,
  demoOrders,
  demoReplenishment,
  demoSalesReport,
  demoConnections,
  demoReturns,
  demoCriticalStock,
  demoPurchaseOrders,
  demoListingHealth,
  demoVelocity,
  demoCustomers
} from "./demoData";

export class ApiClientError extends Error {}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

export interface ApiClientOptions {
  sellerId: string;
  fetchImpl?: typeof fetch;
  baseUrl?: string;
}

/**
 * Typed API boundary for the merchant panel. Falls back to demo/mock data
 * whenever the backend URL isn't configured or the request fails, so the
 * dashboard is always usable during frontend-only development/demos
 * (acceptance criteria: "Typed API boundary with mock/demo fallback until
 * backend integration").
 */
export class ApiClient {
  private readonly sellerId: string;
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string | undefined;

  constructor(opts: ApiClientOptions) {
    this.sellerId = opts.sellerId;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.baseUrl = opts.baseUrl ?? API_BASE_URL;
  }

  get isDemoMode(): boolean {
    return !this.baseUrl;
  }

  async getDashboardKpis(): Promise<{ data: DashboardKpis; demo: boolean }> {
    if (!this.baseUrl) return { data: demoKpis, demo: true };
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/api/dashboard/kpis?sellerId=${this.sellerId}`);
      if (!res.ok) throw new ApiClientError(`kpis_http_${res.status}`);
      return { data: (await res.json()) as DashboardKpis, demo: false };
    } catch {
      return { data: demoKpis, demo: true };
    }
  }

  async getReturnableOrderItems(orderId: string): Promise<ReturnableOrderItem[]> {
    if (!this.baseUrl) return [];
    const res = await this.fetchImpl(`${this.baseUrl}/api/orders/${orderId}/returnable-items?sellerId=${this.sellerId}`);
    if (!res.ok) throw new ApiClientError(`returnable_items_http_${res.status}`);
    return ((await res.json()) as { items: ReturnableOrderItem[] }).items;
  }

  async createReturn(input: { orderId: string; orderItemId: string; quantity: number; reason?: string }): Promise<ReturnRequest> {
    if (!this.baseUrl) throw new ApiClientError("returns_unavailable_in_demo");
    const res = await this.fetchImpl(`${this.baseUrl}/api/returns`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        sellerId: this.sellerId,
        orderId: input.orderId,
        reason: input.reason || undefined,
        items: [{ orderItemId: input.orderItemId, quantity: input.quantity, restock: true }]
      })
    });
    if (!res.ok) throw new ApiClientError(`create_return_http_${res.status}`);
    return (await res.json()) as ReturnRequest;
  }


  async getSalesReport(): Promise<{ data: SalesReport; demo: boolean }> {
    if (!this.baseUrl) return { data: demoSalesReport, demo: true };
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/api/dashboard/reports/sales?sellerId=${this.sellerId}`);
      if (!res.ok) throw new ApiClientError(`sales_report_http_${res.status}`);
      return { data: (await res.json()) as SalesReport, demo: false };
    } catch {
      return { data: demoSalesReport, demo: true };
    }
  }


  async getChannelConnections(): Promise<{ data: ChannelConnection[]; demo: boolean }> {
    if (!this.baseUrl) return { data: demoConnections, demo: true };
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/api/connectors?sellerId=${this.sellerId}`);
      if (!res.ok) throw new ApiClientError(`connectors_http_${res.status}`);
      const body = (await res.json()) as { items: ChannelConnection[] };
      return { data: body.items, demo: false };
    } catch {
      return { data: demoConnections, demo: true };
    }
  }


  async getReturns(): Promise<{ data: ReturnRequest[]; demo: boolean }> {
    if (!this.baseUrl) return { data: demoReturns, demo: true };
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/api/returns?sellerId=${this.sellerId}`);
      if (!res.ok) throw new ApiClientError(`returns_http_${res.status}`);
      const body = (await res.json()) as { items: ReturnRequest[] };
      return { data: body.items, demo: false };
    } catch {
      return { data: demoReturns, demo: true };
    }
  }

  async getCriticalStock(): Promise<{ data: CriticalStockItem[]; demo: boolean }> {
    if (!this.baseUrl) return { data: demoCriticalStock, demo: true };
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/api/inventory/critical?sellerId=${this.sellerId}`);
      if (!res.ok) throw new ApiClientError(`critical_stock_http_${res.status}`);
      const body = (await res.json()) as { items: CriticalStockItem[] };
      return { data: body.items, demo: false };
    } catch {
      return { data: demoCriticalStock, demo: true };
    }
  }

  async getSyncConnectionErrors(): Promise<{ data: SyncConnectionError[]; demo: boolean }> {
    if (!this.baseUrl) return { data: [], demo: true };
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/api/sync/connection-errors?sellerId=${this.sellerId}`);
      if (!res.ok) throw new ApiClientError(`sync_errors_http_${res.status}`);
      const body = (await res.json()) as { errors: SyncConnectionError[] };
      return { data: body.errors, demo: false };
    } catch {
      return { data: [], demo: true };
    }
  }

  async getOrderHub(filters: OrderHubFilters = {}): Promise<{ data: OrderHubRow[]; demo: boolean }> {
    if (!this.baseUrl) return { data: filterDemoOrders(filters), demo: true };
    try {
      const params = new URLSearchParams({ sellerId: this.sellerId, ...stripUndefined(filters) });
      const res = await this.fetchImpl(`${this.baseUrl}/api/orders?${params.toString()}`);
      if (!res.ok) throw new ApiClientError(`orders_http_${res.status}`);
      const body = (await res.json()) as { items: OrderHubRow[] };
      return { data: body.items, demo: false };
    } catch {
      return { data: filterDemoOrders(filters), demo: true };
    }
  }

  async getReplenishmentSuggestions(): Promise<{ data: ReplenishmentSuggestion[]; demo: boolean }> {
    if (!this.baseUrl) return { data: demoReplenishment, demo: true };
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/api/purchasing/suggestions?sellerId=${this.sellerId}`);
      if (!res.ok) throw new ApiClientError(`replenishment_http_${res.status}`);
      const body = (await res.json()) as { items: ReplenishmentSuggestion[] };
      return { data: body.items, demo: false };
    } catch {
      return { data: demoReplenishment, demo: true };
    }
  }

  async getPurchaseOrders(): Promise<{ data: PurchaseOrder[]; demo: boolean }> {
    if (!this.baseUrl) return { data: demoPurchaseOrders, demo: true };
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/api/purchasing/orders?sellerId=${this.sellerId}`);
      if (!res.ok) throw new ApiClientError(`purchase_orders_http_${res.status}`);
      const body = (await res.json()) as { items: PurchaseOrder[] };
      return { data: body.items, demo: false };
    } catch {
      return { data: demoPurchaseOrders, demo: true };
    }
  }

  async createPurchaseOrder(input: {
    supplierName?: string;
    items: Array<{ skuId: string; quantity: number; unitCost?: number }>;
  }): Promise<PurchaseOrder> {
    if (!this.baseUrl) throw new ApiClientError("purchasing_unavailable_in_demo");
    const res = await this.fetchImpl(`${this.baseUrl}/api/purchasing/orders`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sellerId: this.sellerId, ...input })
    });
    if (!res.ok) throw new ApiClientError(`create_purchase_order_http_${res.status}`);
    return (await res.json()) as PurchaseOrder;
  }

  async receivePurchaseOrderItem(purchaseOrderId: string, itemId: string, quantity: number) {
    if (!this.baseUrl) throw new ApiClientError("purchasing_unavailable_in_demo");
    const res = await this.fetchImpl(
      `${this.baseUrl}/api/purchasing/orders/${purchaseOrderId}/items/${itemId}/receive`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sellerId: this.sellerId, quantity })
      }
    );
    if (!res.ok) throw new ApiClientError(`receive_purchase_order_http_${res.status}`);
    return (await res.json()) as { quantityReceived: number; status: string };
  }

  async getListingHealth(): Promise<{ data: ListingHealthSummary; demo: boolean }> {
    if (!this.baseUrl) return { data: demoListingHealth, demo: true };
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/api/listing-health?sellerId=${this.sellerId}`);
      if (!res.ok) throw new ApiClientError(`listing_health_http_${res.status}`);
      return { data: (await res.json()) as ListingHealthSummary, demo: false };
    } catch {
      return { data: demoListingHealth, demo: true };
    }
  }

  async getVelocityReport(): Promise<{ data: VelocityReport; demo: boolean }> {
    if (!this.baseUrl) return { data: demoVelocity, demo: true };
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/api/analytics/velocity?sellerId=${this.sellerId}`);
      if (!res.ok) throw new ApiClientError(`velocity_http_${res.status}`);
      return { data: (await res.json()) as VelocityReport, demo: false };
    } catch {
      return { data: demoVelocity, demo: true };
    }
  }

  async getCustomerInsights(): Promise<{ data: CustomerInsights; demo: boolean }> {
    if (!this.baseUrl) return { data: demoCustomers, demo: true };
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/api/analytics/customers?sellerId=${this.sellerId}`);
      if (!res.ok) throw new ApiClientError(`customers_http_${res.status}`);
      return { data: (await res.json()) as CustomerInsights, demo: false };
    } catch {
      return { data: demoCustomers, demo: true };
    }
  }

  async updateOrderStatus(
    orderId: string,
    status: FulfillmentStatus,
    trackingCode?: string
  ): Promise<{ status: string; trackingCode: string | null }> {
    if (!this.baseUrl) throw new ApiClientError("fulfillment_unavailable_in_demo");
    const res = await this.fetchImpl(`${this.baseUrl}/api/orders/${orderId}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sellerId: this.sellerId, status, trackingCode })
    });
    if (!res.ok) throw new ApiClientError(`update_order_status_http_${res.status}`);
    return (await res.json()) as { status: string; trackingCode: string | null };
  }
}

function stripUndefined(obj: OrderHubFilters): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v) out[k] = v;
  }
  return out;
}

/**
 * Mirrors the backend's date handling: a date-only bound (`YYYY-MM-DD`) covers
 * the whole calendar day, so `to=2026-08-01` also includes orders placed later
 * that day. Full ISO timestamps are compared as given.
 */
function dateBound(value: string, endOfDay: boolean): number {
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z` : value;
  return new Date(iso).getTime();
}

export function filterDemoOrders(filters: OrderHubFilters): OrderHubRow[] {
  const from = filters.from ? dateBound(filters.from, false) : undefined;
  const to = filters.to ? dateBound(filters.to, true) : undefined;
  return demoOrders.filter((order) => {
    if (filters.channel && order.channelCode !== filters.channel) return false;
    if (filters.status && order.status !== filters.status) return false;
    const placed = new Date(order.placedAt).getTime();
    if (from !== undefined && placed < from) return false;
    if (to !== undefined && placed > to) return false;
    return true;
  });
}
