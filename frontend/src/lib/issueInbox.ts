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

// Demo inbox sources come from the shared demo scenario so every panel agrees.
export { demoListingHealth as demoInboxHealth, demoSyncErrors as demoInboxSync } from "./demoData";
