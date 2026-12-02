export const products = {
  tea: { name: "چای بهارنارنج", bin: "A-01", perBundle: 2 },
  mug: { name: "فنجان سفالی", bin: "B-02", perBundle: 1 },
  card: { name: "کارت هدیه", bin: "C-01", perBundle: 1 }
} as const;

type Sku = keyof typeof products;
type Stock = Record<Sku, number>;
type Location = "tehran" | "karaj";
type Channel = "basalam" | "woocommerce" | "instagram";
export type Scenario = "regular" | "yalda" | "closure";
export const locations = { tehran: "انبار تهران", karaj: "انبار کرج" };
export const channels = { basalam: "باسلام", woocommerce: "ووکامرس", instagram: "اینستاگرام" };
export const scenarios: Record<Scenario, { name: string; detail: string }> = {
  regular: { name: "روز عادی", detail: "هر دو انبار فعال‌اند؛ چهار سفارش در صف است." },
  yalda: { name: "فروش شب یلدا", detail: "سه سفارش بیشتر وارد صف می‌شود؛ رقابت بر سر قطعات بسته را ببینید." },
  closure: { name: "تعطیلی انبار تهران", detail: "موجودی تهران قابل ارسال نیست؛ سفارش‌ها فقط از کرج بررسی می‌شوند." }
};

const skus = Object.keys(products) as Sku[];
const stock: Record<Location, Stock> = { tehran: { tea: 15, mug: 7, card: 10 }, karaj: { tea: 8, mug: 7, card: 7 } };
type DemoOrder = { id: string; channel: Channel; destination: Location; bundles: number; extraTea: number };
const baseOrders: DemoOrder[] = [
  { id: "NR-101", channel: "basalam", destination: "tehran", bundles: 2, extraTea: 0 },
  { id: "NR-102", channel: "instagram", destination: "tehran", bundles: 1, extraTea: 1 },
  { id: "NR-103", channel: "woocommerce", destination: "karaj", bundles: 2, extraTea: 0 },
  { id: "NR-104", channel: "woocommerce", destination: "tehran", bundles: 1, extraTea: 0 }
];
const campaignOrders: DemoOrder[] = [
  { id: "NR-105", channel: "basalam", destination: "tehran", bundles: 3, extraTea: 0 },
  { id: "NR-106", channel: "instagram", destination: "tehran", bundles: 1, extraTea: 0 },
  { id: "NR-107", channel: "woocommerce", destination: "karaj", bundles: 2, extraTea: 0 }
];

export function bundleCapacity(inventory: Stock) {
  return Math.min(...skus.map((sku) => Math.floor(inventory[sku] / products[sku].perBundle)));
}

export function simulateStudio(scenario: Scenario, expeditedInstagram: boolean) {
  const active: Location[] = scenario === "closure" ? ["karaj"] : ["tehran", "karaj"];
  const remaining = { tehran: { ...stock.tehran }, karaj: { ...stock.karaj } };
  const picks = { tehran: { tea: 0, mug: 0, card: 0 }, karaj: { tea: 0, mug: 0, card: 0 } };
  const orders = (scenario === "yalda" ? [...baseOrders, ...campaignOrders] : baseOrders).map((order) => ({
    ...order,
    expedited: expeditedInstagram && order.channel === "instagram" && order.destination === "tehran"
  })).sort((a, b) => Number(b.expedited) - Number(a.expedited));

  const routes = orders.map((order) => {
    const required = (sku: Sku) => order.bundles * products[sku].perBundle + (sku === "tea" ? order.extraTea : 0);
    const preferred = [order.destination, order.destination === "tehran" ? "karaj" : "tehran"] as const;
    const location = preferred.find((id) => active.includes(id) && skus.every((sku) => remaining[id][sku] >= required(sku)));
    // Reserve all components together; blocked orders reserve nothing.
    if (location) for (const sku of skus) {
      remaining[location][sku] -= required(sku);
      picks[location][sku] += required(sku);
    }
    return { ...order, location, courier: location ? (order.expedited ? "پیک اولویت‌دار" : "ارسال عادی") : null };
  });

  return {
    routes,
    inventory: active.map((location) => ({ location, before: bundleCapacity(stock[location]), after: bundleCapacity(remaining[location]) })),
    picks: active.flatMap((location) => skus.filter((sku) => picks[location][sku] > 0).map((sku) => ({
      id: `${location}-${sku}`, location, sku, quantity: picks[location][sku]
    })))
  };
}

// Closed sales from the previous period, independent of today's pending orders.
export const settlements: { channel: Channel; id: string; gross: number; fees: number; refunds: number; received: number | null }[] = [
  { channel: "basalam", id: "SET-081", gross: 4_260_000, fees: 341_000, refunds: 590_000, received: 3_249_000 },
  { channel: "woocommerce", id: "SET-082", gross: 3_800_000, fees: 95_000, refunds: 0, received: 3_705_000 },
  { channel: "instagram", id: "SET-083", gross: 2_100_000, fees: 0, refunds: 420_000, received: null }
];

export function reconcile(channel: Channel) {
  const record = settlements.find((entry) => entry.channel === channel)!;
  const expected = record.gross - record.fees - record.refunds;
  const difference = record.received === null ? null : record.received - expected;
  return { ...record, expected, difference, status: difference === null ? "pending" : difference === 0 ? "matched" : "mismatch" } as const;
}
