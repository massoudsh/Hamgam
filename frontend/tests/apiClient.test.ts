import { describe, it, expect, vi } from "vitest";
import { ApiClient } from "@/lib/apiClient";
import { demoKpis, demoOrders } from "@/lib/demoData";

describe("ApiClient", () => {
  it("falls back to demo KPIs when no baseUrl is configured", async () => {
    const client = new ApiClient({ sellerId: "s1" });
    const result = await client.getDashboardKpis();
    expect(result.demo).toBe(true);
    expect(result.data).toEqual(demoKpis);
  });

  it("falls back to demo data when the backend request fails", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error("network down"));
    const client = new ApiClient({ sellerId: "s1", baseUrl: "http://localhost:4000", fetchImpl });
    const result = await client.getDashboardKpis();
    expect(result.demo).toBe(true);
    expect(result.data).toEqual(demoKpis);
  });

  it("uses live backend data when the request succeeds", async () => {
    const liveKpis = { ordersLast30Days: 1, criticalStockSkuCount: 0, overslellingPreventedCount: 0 };
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => liveKpis });
    const client = new ApiClient({ sellerId: "s1", baseUrl: "http://localhost:4000", fetchImpl });
    const result = await client.getDashboardKpis();
    expect(result.demo).toBe(false);
    expect(result.data).toEqual(liveKpis);
  });

  it("loads returnable items and submits a restocking return", async () => {
    const item = { id: "item1", skuId: "sku1", canonicalTitle: "کالای تست", quantity: 2 };
    const created = { id: "return1", orderId: "order1", status: "received", reason: null, createdAt: "2026-10-12T00:00:00Z", items: [] };
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ items: [item] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => created });
    const client = new ApiClient({ sellerId: "seller1", baseUrl: "http://localhost:4000", fetchImpl });
    await expect(client.getReturnableOrderItems("order1")).resolves.toEqual([item]);
    await expect(client.createReturn({ orderId: "order1", orderItemId: "item1", quantity: 1 })).resolves.toEqual(created);
    expect(fetchImpl.mock.calls[1][1]).toMatchObject({ method: "POST" });
  });


  it("loads sales reports", async () => {
    const report = { byChannel: [], byStatus: [{ status: "new", orderCount: 2 }] };
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => report });
    const client = new ApiClient({ sellerId: "s1", baseUrl: "http://localhost:4000", fetchImpl });
    await expect(client.getSalesReport()).resolves.toEqual({ data: report, demo: false });
  });


  it("loads channel connections", async () => {
    const items = [{ id: "c1", code: "woocommerce", displayName: "ووکامرس", status: "active", lastSyncedAt: null, lastError: null }];
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ items }) });
    const client = new ApiClient({ sellerId: "s1", baseUrl: "http://localhost:4000", fetchImpl });
    await expect(client.getChannelConnections()).resolves.toEqual({ data: items, demo: false });
  });


  it("loads return history", async () => {
    const items = [{ id: "r1", orderId: "o1", status: "received", reason: "خرابی", createdAt: "2026-10-12T00:00:00Z", items: [] }];
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ items }) });
    const client = new ApiClient({ sellerId: "s1", baseUrl: "http://localhost:4000", fetchImpl });
    await expect(client.getReturns()).resolves.toEqual({ data: items, demo: false });
  });


  it("loads critical stock", async () => {
    const items = [{ skuId: "sku1", quantityOnHand: 1, lowStockThreshold: 3, internalCode: "SKU-1", canonicalTitle: "کالای تست" }];
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ items }) });
    const client = new ApiClient({ sellerId: "s1", baseUrl: "http://localhost:4000", fetchImpl });
    await expect(client.getCriticalStock()).resolves.toEqual({ data: items, demo: false });
  });


  it("loads connection errors", async () => {
    const errors = [{ channelConnectionId: "c1", channelCode: "woocommerce", channelDisplayName: "ووکامرس", lastError: "timeout", updatedAt: "2026-10-12T00:00:00Z" }];
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ errors }) });
    const client = new ApiClient({ sellerId: "s1", baseUrl: "http://localhost:4000", fetchImpl });
    await expect(client.getSyncConnectionErrors()).resolves.toEqual({ data: errors, demo: false });
  });

  it("returns no connection errors in demo mode", async () => {
    const client = new ApiClient({ sellerId: "s1" });
    await expect(client.getSyncConnectionErrors()).resolves.toEqual({ data: [], demo: true });
  });


  it("treats a date-only filter bound as the whole day for demo orders", async () => {
    const client = new ApiClient({ sellerId: "s1" });
    const { data } = await client.getOrderHub({ from: "2026-07-31", to: "2026-07-31" });
    expect(data.map((order) => order.id)).toEqual(["demo-3"]);
  });

  it("serves a consistent demo scenario across every panel", async () => {
    const client = new ApiClient({ sellerId: "s1" });
    expect((await client.getCriticalStock()).data.length).toBeGreaterThan(0);
    expect((await client.getReturns()).data.length).toBeGreaterThan(0);
    expect((await client.getChannelConnections()).data.length).toBeGreaterThan(0);
    expect((await client.getSalesReport()).data.byChannel.length).toBeGreaterThan(0);
    expect((await client.getListingHealth()).data.items.length).toBeGreaterThan(0);
    expect((await client.getVelocityReport()).data.items.length).toBeGreaterThan(0);
    expect((await client.getCustomerInsights()).data.topCustomers.length).toBeGreaterThan(0);
    expect((await client.getPurchaseOrders()).data.length).toBeGreaterThan(0);
  });

  it("filters demo orders by channel", async () => {
    const client = new ApiClient({ sellerId: "s1" });
    const { data } = await client.getOrderHub({ channel: "basalam" });
    expect(data.every((o) => o.channelCode === "basalam")).toBe(true);
    expect(data.length).toBeGreaterThan(0);
    expect(data.length).toBeLessThan(demoOrders.length);
  });

  it("connects a channel and imports listings and orders through lifecycle endpoints", async () => {
    const connection = { id: "c1", code: "woocommerce", displayName: "ووکامرس", status: "active", lastSyncedAt: null, lastError: null };
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ items: [] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => connection })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ imported: 1, updated: 0, skipped: 0 }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ pulled: 1, created: 1, duplicate: 0, outOfStockSkuIds: [] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ totalJobs: 1 }) });
    const client = new ApiClient({ sellerId: "s1", baseUrl: "http://localhost:4000", fetchImpl });

    await expect(client.getChannelCatalog()).resolves.toEqual({ data: [], demo: false });
    await expect(client.connectChannel("woocommerce", { siteUrl: "https://shop.test" })).resolves.toEqual(connection);
    expect(JSON.parse(fetchImpl.mock.calls[1][1].body)).toEqual({
      sellerId: "s1",
      credentials: { siteUrl: "https://shop.test" }
    });
    await expect(client.importChannelListings("c1")).resolves.toMatchObject({ imported: 1 });
    await expect(client.importChannelOrders("c1")).resolves.toMatchObject({ created: 1 });
    await expect(client.getSyncMetrics()).resolves.toEqual({ data: { totalJobs: 1 }, demo: false });
    expect(fetchImpl.mock.calls[2][0]).toBe("http://localhost:4000/api/connectors/c1/import-listings");
    expect(fetchImpl.mock.calls[3][0]).toBe("http://localhost:4000/api/connectors/c1/import-orders");
  });
});
