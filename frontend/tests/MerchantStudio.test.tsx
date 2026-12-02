import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MerchantStudio } from "@/components/MerchantStudio";
import { bundleCapacity, reconcile, simulateStudio } from "@/lib/studio";

describe("merchant studio", () => {
  it("caps bundles by the limiting component and batches reserved components by bin", () => {
    expect(bundleCapacity({ tea: 5, mug: 7, card: 6 })).toBe(2);
    const plan = simulateStudio("regular", false);
    expect(plan.inventory).toEqual([
      { location: "tehran", before: 7, after: 3 },
      { location: "karaj", before: 4, after: 2 }
    ]);
    expect(plan.picks.find(({ id }) => id === "tehran-tea")?.quantity).toBe(9);
  });

  it("reroutes when a warehouse closes and reserves nothing for blocked orders", () => {
    const plan = simulateStudio("closure", false);
    expect(plan.routes.map(({ location }) => location)).toEqual(["karaj", "karaj", undefined, undefined]);
    expect(plan.picks.map(({ quantity }) => quantity)).toEqual([7, 3, 3]);
    expect(simulateStudio("regular", false).routes.every(({ location }) => location)).toBe(true);
  });

  it("changes which orders get stock when the Yalda priority rule is enabled", () => {
    const standard = simulateStudio("yalda", false);
    const priority = simulateStudio("yalda", true);
    expect(standard.routes.find(({ id }) => id === "NR-105")?.location).toBe("tehran");
    expect(priority.routes.find(({ id }) => id === "NR-105")?.location).toBeUndefined();
    expect(priority.routes.find(({ id }) => id === "NR-107")?.location).toBe("karaj");
    expect(priority.routes.slice(0, 2).every(({ courier }) => courier === "پیک اولویت‌دار")).toBe(true);
  });

  it("keeps missing deposits distinct from bank mismatches", () => {
    expect(reconcile("basalam")).toMatchObject({ expected: 3_329_000, difference: -80_000, status: "mismatch" });
    expect(reconcile("woocommerce")).toMatchObject({ difference: 0, status: "matched" });
    expect(reconcile("instagram")).toMatchObject({ difference: null, status: "pending" });
  });

  it("lets sellers switch scenarios, preview priority, track picks, and reset", () => {
    render(<MerchantStudio />);
    const scenario = screen.getByLabelText("سناریوی فروش");
    const rule = screen.getByRole("checkbox", { name: "فعال‌سازی قاعده" });
    fireEvent.change(scenario, { target: { value: "yalda" } });
    const picking = within(screen.getByRole("region", { name: "فهرست برداشت گروهی" }));
    const firstPick = () => picking.getAllByRole("checkbox")[0];
    fireEvent.click(firstPick());
    expect(firstPick()).toBeChecked();
    fireEvent.click(rule);
    expect(firstPick()).not.toBeChecked();
    expect(screen.getAllByText("پیک اولویت‌دار")).toHaveLength(2);
    fireEvent.change(screen.getByLabelText("کانال تسویه"), { target: { value: "instagram" } });
    expect(screen.getByText("منتظر واریز")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "بازنشانی آزمایش" }));
    expect(scenario).toHaveValue("regular");
    expect(rule).not.toBeChecked();
    expect(screen.getByText(/مغایرت:/)).toBeInTheDocument();
  });
});
