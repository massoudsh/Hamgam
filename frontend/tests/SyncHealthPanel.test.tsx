import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SyncHealthPanel } from "@/components/SyncHealthPanel";
import { ApiClient } from "@/lib/apiClient";
import type { ChannelConnection, SyncJobRow, SyncMetrics } from "@/lib/types";

const sellerId = "00000000-0000-0000-0000-000000000000";

const connection: ChannelConnection = {
  id: "conn-1",
  code: "basalam",
  displayName: "باسلام",
  status: "error",
  lastSyncedAt: null,
  lastError: "ETIMEDOUT",
  disconnectedAt: null
};

const failedJob: SyncJobRow = {
  id: 7,
  channelListingId: "listing-1",
  jobType: "inventory_push",
  status: "failed",
  attemptCount: 2,
  errorMessage: "HTTP 429 too many requests",
  createdAt: "2026-12-28T10:00:00Z",
  finishedAt: "2026-12-28T10:01:00Z",
  durationMs: 1200,
  idempotencyKey: null
};

const metrics: SyncMetrics = {
  totalJobs: 4,
  successfulJobs: 2,
  failedJobs: 1,
  pendingJobs: 1,
  successRate: 0.5,
  avgLatencyMs: 820,
  p95LatencyMs: 1500,
  mismatches: 1,
  lastSuccessAt: "2026-12-28T09:00:00Z"
};

describe("SyncHealthPanel", () => {
  it("shows metrics, plain-language failures, and requires confirmation for bulk retry", async () => {
    const client = new ApiClient({ sellerId, baseUrl: "https://example.test" });
    vi.spyOn(client, "getSyncMetrics").mockResolvedValue({ data: metrics, demo: false });
    vi.spyOn(client, "getSyncJobs").mockResolvedValue({
      data: [failedJob, { ...failedJob, id: 8, errorMessage: "channel_disconnected" }],
      demo: false
    });
    const retry = vi.spyOn(client, "retrySyncJob").mockResolvedValue({
      job: { ...failedJob, status: "success", errorMessage: null },
      alreadySucceeded: false
    });
    const onRefresh = vi.fn();

    render(<SyncHealthPanel client={client} connections={[connection]} isDemo={false} onRefresh={onRefresh} />);

    expect(await screen.findByText("نرخ موفقیت")).toBeInTheDocument();
    expect(screen.getByText("اختلاف موجودی")).toBeInTheDocument();
    expect(screen.getAllByText(/کانال موقتاً درخواست‌ها را محدود کرده است/).length).toBeGreaterThan(0);
    expect(screen.getByText(/پاسخی از کانال نرسید/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "تلاش دوباره برای همهٔ ناموفق‌ها" }));
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByText(/به‌صورت تک‌به‌تک/)).toBeInTheDocument();
    expect(retry).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "تأیید و تلاش دوباره" }));
    await waitFor(() => expect(retry).toHaveBeenCalledTimes(2));
    expect(onRefresh).toHaveBeenCalled();
  });

  it("previews reconciliation before applying changes", async () => {
    const client = new ApiClient({ sellerId, baseUrl: "https://example.test" });
    vi.spyOn(client, "getSyncMetrics").mockResolvedValue({ data: metrics, demo: false });
    vi.spyOn(client, "getSyncJobs").mockResolvedValue({ data: [], demo: false });
    const reconcile = vi.spyOn(client, "reconcileListings")
      .mockResolvedValueOnce({
        items: [{ skuId: "s1", channelListingId: "l1", channelCode: "basalam", externalProductId: "p1", expectedStock: 5, channelStock: 2, expectedActive: true, channelActive: true, action: "push_stock" }],
        pushed: { attempted: 0, succeeded: 0, failed: 0 }
      })
      .mockResolvedValueOnce({
        items: [],
        pushed: { attempted: 1, succeeded: 1, failed: 0 }
      });

    render(<SyncHealthPanel client={client} connections={[]} isDemo={false} onRefresh={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "بررسی اختلاف‌ها" }));
    await waitFor(() => expect(reconcile).toHaveBeenCalledWith(false));
    expect(await screen.findByText(/مورد اختلاف پیدا شد/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "اصلاح خودکار" }));
    fireEvent.click(screen.getByRole("button", { name: "تأیید و اصلاح" }));
    await waitFor(() => expect(reconcile).toHaveBeenCalledWith(true));
    expect(await screen.findByText(/مورد از .* مورد ارسال‌شده اصلاح شد/)).toBeInTheDocument();
  });
});
