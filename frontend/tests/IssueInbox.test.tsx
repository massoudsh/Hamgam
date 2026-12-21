import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { IssueInbox } from "@/components/IssueInbox";
import { ApiClient } from "@/lib/apiClient";
import { demoInboxHealth, demoInboxSync, emptyListingHealth, prioritizeIssues } from "@/lib/issueInbox";
import { useIssueInbox } from "@/lib/useIssueInbox";

function Inbox({ client }: { client: ApiClient }) {
  return <IssueInbox {...useIssueInbox(client)} />;
}

const sellerId = "00000000-0000-0000-0000-000000000000";

describe("issue inbox", () => {
  it("orders urgent issues first and groups multiple problems in one listing row", () => {
    const health = { ...demoInboxHealth, items: [...demoInboxHealth.items].reverse() };
    const result = prioritizeIssues(demoInboxSync, health);
    expect(result.map(({ severity }) => severity)).toEqual(["error", "error", "error", "warning"]);
    expect(result.filter(({ id }) => id === "listing:demo-tea")).toHaveLength(1);
  });

  it("labels mock data and allows filtering to listing issues", () => {
    render(<Inbox client={new ApiClient({ sellerId, baseUrl: "" })} />);
    expect(screen.getByText("دادهٔ ساختگی")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("نوع مورد"), { target: { value: "listing" } });
    expect(screen.queryByText("خطای اتصال", { selector: "strong" })).not.toBeInTheDocument();
    expect(screen.getByText("فنجان سفالی")).toBeInTheDocument();
  });

  it("shows partial results on failure, then replaces them on refresh", async () => {
    const client = new ApiClient({ sellerId, baseUrl: "https://example.test" });
    const sync = vi.spyOn(client, "getSyncConnectionErrors")
      .mockResolvedValueOnce({ data: demoInboxSync, demo: false })
      .mockResolvedValueOnce({ data: [], demo: false });
    vi.spyOn(client, "getListingHealth")
      .mockResolvedValueOnce({ data: emptyListingHealth, demo: true })
      .mockResolvedValueOnce({ data: emptyListingHealth, demo: false });
    render(<Inbox client={client} />);
    expect(await screen.findByText(/نتیجه ممکن است ناقص باشد/)).toBeInTheDocument();
    expect(screen.getByText("خطای اتصال", { selector: "strong" })).toBeInTheDocument();
    expect(screen.queryByText("چای بهارنارنج")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "بررسی دوباره" }));
    expect(await within(screen.getByRole("status")).findByText("موردی برای این فیلتر پیدا نشد.")).toBeInTheDocument();
    expect(screen.queryByText(/نتیجه ممکن است ناقص باشد/)).not.toBeInTheDocument();
    expect(sync).toHaveBeenCalledTimes(2);
  });
});
