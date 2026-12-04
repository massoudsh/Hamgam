import type { ListingHealthRow, ListingHealthSummary, ListingIssue, SyncConnectionError } from "./types";

export const listingIssueLabels: Record<ListingIssue, string> = {
  unmatched: "بدون تطبیق کالا",
  stock_mismatch: "اختلاف موجودی",
  inactive_with_stock: "غیرفعال با موجودی",
  active_out_of_stock: "فعال بدون موجودی",
  stale_sync: "همگام‌سازی قدیمی"
};

export const emptyListingHealth: ListingHealthSummary = {
  totalListings: 0, healthy: 0, withWarnings: 0, withErrors: 0, items: []
};

export type InboxIssue =
  | { kind: "sync"; id: string; severity: "error"; source: SyncConnectionError }
  | { kind: "listing"; id: string; severity: "error" | "warning"; source: ListingHealthRow };

export function prioritizeIssues(errors: SyncConnectionError[], health: ListingHealthSummary | null): InboxIssue[] {
  const issues: InboxIssue[] = errors.map((source) => ({
    kind: "sync", id: `sync:${source.channelConnectionId}`, severity: "error", source
  }));
  for (const source of health?.items ?? []) {
    if (source.severity !== "ok" && source.issues.length) {
      issues.push({ kind: "listing", id: `listing:${source.channelListingId}`, severity: source.severity, source });
    }
  }
  return issues.sort((a, b) => Number(b.severity === "error") - Number(a.severity === "error"));
}

export const demoInboxSync: SyncConnectionError[] = [{
  channelConnectionId: "demo-woo", channelCode: "woocommerce", channelDisplayName: "ووکامرس",
  lastError: null, updatedAt: "2026-12-03T08:30:00Z"
}];

export const demoInboxHealth: ListingHealthSummary = {
  totalListings: 3, healthy: 0, withErrors: 2, withWarnings: 1,
  items: [
    {
      channelListingId: "demo-tea", channelCode: "basalam", channelDisplayName: "باسلام",
      externalProductId: "NR-TEA-01", skuId: "demo-sku-tea", internalCode: "TEA-01", canonicalTitle: "چای بهارنارنج",
      isActive: true, channelStock: 5, channelPrice: null, quantityOnHand: 0,
      lastSyncedAt: "2026-12-03T07:00:00Z", issues: ["stock_mismatch", "active_out_of_stock"], severity: "error"
    },
    {
      channelListingId: "demo-mug", channelCode: "woocommerce", channelDisplayName: "ووکامرس",
      externalProductId: "NR-MUG-06", skuId: null, internalCode: null, canonicalTitle: "فنجان سفالی",
      isActive: true, channelStock: 3, channelPrice: null, quantityOnHand: null,
      lastSyncedAt: null, issues: ["unmatched"], severity: "error"
    },
    {
      channelListingId: "demo-card", channelCode: "basalam", channelDisplayName: "باسلام",
      externalProductId: "NR-CARD-02", skuId: "demo-sku-card", internalCode: "CARD-02", canonicalTitle: "کارت هدیه",
      isActive: false, channelStock: 4, channelPrice: null, quantityOnHand: 4,
      lastSyncedAt: "2026-12-03T07:00:00Z", issues: ["inactive_with_stock"], severity: "warning"
    }
  ]
};
