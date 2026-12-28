import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { OnboardingGuide } from "@/components/OnboardingGuide";
import { ApiClient } from "@/lib/apiClient";
import { syncErrorCopy } from "@/lib/syncErrors";
import type { ChannelCatalogItem, ChannelConnection, SkuListRow } from "@/lib/types";

const sellerId = "00000000-0000-0000-0000-000000000000";

const catalog: ChannelCatalogItem[] = [
  {
    id: 1,
    code: "woocommerce",
    displayName: "ووکامرس",
    supportsWebhook: true,
    credentialFields: ["siteUrl", "consumerKey", "consumerSecret"],
    permissionsNote: "کلید REST با دسترسی خواندن و نوشتن."
  }
];

const connection: ChannelConnection = {
  id: "conn-1",
  code: "woocommerce",
  displayName: "ووکامرس",
  status: "active",
  lastSyncedAt: null,
  lastError: null,
  disconnectedAt: null,
  configured: true
};

describe("OnboardingGuide", () => {
  it("connects a channel, creates initial stock, and continues through imports", async () => {
    const client = new ApiClient({ sellerId, baseUrl: "https://example.test" });
    const connect = vi.spyOn(client, "connectChannel").mockResolvedValue(connection);
    vi.spyOn(client, "getChannelCatalog").mockResolvedValue({ data: catalog, demo: false });
    vi.spyOn(client, "getSkus").mockResolvedValue({ data: [], demo: false });
    const createdSku: SkuListRow = {
      id: "sku-1",
      internalCode: "TEA-01",
      canonicalTitle: "چای بهارنارنج",
      quantityOnHand: 12,
      lowStockThreshold: 3
    };
    const createSku = vi.spyOn(client, "createSku").mockResolvedValue(createdSku);
    const importListings = vi.spyOn(client, "importChannelListings").mockResolvedValue({
      imported: 2,
      updated: 1,
      skipped: 0,
      listings: [{ id: "l1", matchStatus: "unmatched" }]
    });
    const importOrders = vi.spyOn(client, "importChannelOrders").mockResolvedValue({
      pulled: 3,
      created: 2,
      duplicate: 1,
      outOfStockSkuIds: ["sku-1"]
    });
    const onRefresh = vi.fn();

    render(<OnboardingGuide client={client} connections={[]} isDemo={false} onRefresh={onRefresh} />);

    const connectForm = await screen.findByRole("region", { name: /مرحلهٔ ۱/ });
    expect(within(connectForm).getByRole("radio", { name: /ووکامرس/ })).toBeChecked();
    fireEvent.change(within(connectForm).getByLabelText(/آدرس سایت فروشگاه/), {
      target: { value: "https://shop.example.com" }
    });
    fireEvent.change(within(connectForm).getByLabelText(/Consumer Key/), { target: { value: "ck_123" } });
    fireEvent.change(within(connectForm).getByLabelText(/Consumer Secret/), { target: { value: "cs_123" } });
    fireEvent.click(within(connectForm).getByRole("button", { name: "اتصال کانال و ادامه" }));

    await waitFor(() => expect(connect).toHaveBeenCalledWith("woocommerce", {
      siteUrl: "https://shop.example.com",
      consumerKey: "ck_123",
      consumerSecret: "cs_123"
    }));
    expect(await screen.findByRole("region", { name: /مرحلهٔ ۲/ })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/کد کالا/), { target: { value: "TEA-01" } });
    fireEvent.change(screen.getByLabelText(/نام کالا/), { target: { value: "چای بهارنارنج" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: /موجودی اولیه/ }), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "ثبت کالا و ادامه" }));
    await waitFor(() => expect(createSku).toHaveBeenCalledWith({
      internalCode: "TEA-01",
      canonicalTitle: "چای بهارنارنج",
      initialStock: 12,
      lowStockThreshold: 3
    }));

    expect(await screen.findByRole("region", { name: /مرحلهٔ ۳/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "دریافت آگهی‌ها" }));
    await waitFor(() => expect(importListings).toHaveBeenCalledWith("conn-1"));
    expect(await screen.findByText(/آگهی هنوز به کالای اصلی وصل نشده است/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "ادامه به دریافت سفارش‌ها" }));
    fireEvent.click(await screen.findByRole("button", { name: "دریافت سفارش‌ها" }));
    await waitFor(() => expect(importOrders).toHaveBeenCalledWith("conn-1"));
    expect(await screen.findByText(/کمبود موجودی دارد/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "پایان راه‌اندازی" }));
    expect(await screen.findByRole("region", { name: /مرحلهٔ ۵/ })).toBeInTheDocument();
    expect(onRefresh).toHaveBeenCalled();
  });

  it("shows plain-language guidance when channel connection fails", async () => {
    const client = new ApiClient({ sellerId, baseUrl: "https://example.test" });
    vi.spyOn(client, "getChannelCatalog").mockResolvedValue({ data: catalog, demo: false });
    vi.spyOn(client, "getSkus").mockResolvedValue({ data: [], demo: false });
    vi.spyOn(client, "connectChannel").mockRejectedValue(new Error("missing_credentials:consumerSecret"));

    render(<OnboardingGuide client={client} connections={[]} isDemo={false} onRefresh={() => {}} />);
    const step = await screen.findByRole("region", { name: /مرحلهٔ ۱/ });
    fireEvent.change(within(step).getByLabelText(/آدرس سایت فروشگاه/), {
      target: { value: "https://shop.example.com" }
    });
    fireEvent.change(within(step).getByLabelText(/Consumer Key/), { target: { value: "ck" } });
    fireEvent.change(within(step).getByLabelText(/Consumer Secret/), { target: { value: "cs" } });
    fireEvent.click(within(step).getByRole("button", { name: "اتصال کانال و ادامه" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/دسترسی کانال تأیید نشد/);
  });

  it("explains demo limitations without allowing live writes", async () => {
    const client = new ApiClient({ sellerId, baseUrl: "" });
    render(<OnboardingGuide client={client} connections={[]} isDemo onRefresh={() => {}} />);
    expect(await screen.findByText(/در حالت نمایشی می‌توانید مراحل را ببینید/)).toBeInTheDocument();
    const step = screen.getByRole("region", { name: /مرحلهٔ ۱/ });
    expect(within(step).getByRole("button", { name: "اتصال کانال و ادامه" })).toBeDisabled();
  });
});

describe("syncErrorCopy", () => {
  it("maps technical failures into actionable Persian copy", () => {
    expect(syncErrorCopy("sync_job_in_progress").action).toBe("wait");
    expect(syncErrorCopy("channel_disconnected").action).toBe("reconnect");
    expect(syncErrorCopy("HTTP 429 too many requests").title).toContain("محدود");
    expect(syncErrorCopy("ETIMEDOUT").action).toBe("retry");
    expect(syncErrorCopy(null).title).toBe("همه‌چیز همگام است");
  });
});
