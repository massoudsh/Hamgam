import type {
  ChannelConnection,
  CriticalStockItem,
  CustomerInsights,
  DashboardKpis,
  ListingHealthSummary,
  OrderHubRow,
  PurchaseOrder,
  ReplenishmentSuggestion,
  ReturnRequest,
  SalesReport,
  SyncConnectionError,
  VelocityReport
} from "./types";

/**
 * Demo/offline fallback data — used when NEXT_PUBLIC_API_URL is unset or the
 * backend is unreachable, so every dashboard section stays demonstrable
 * (docs acceptance criteria: "Typed API boundary with mock/demo fallback
 * until backend integration"). All demo sections share one scenario — the
 * fictional shop «نارنج» — so numbers and names agree across panels.
 */
export const demoKpis: DashboardKpis = {
  ordersLast30Days: 128,
  criticalStockSkuCount: 4,
  overslellingPreventedCount: 7
};

export const demoOrders: OrderHubRow[] = [
  {
    id: "demo-1",
    externalOrderId: "BAS-1042",
    status: "new",
    channelCode: "basalam",
    channelDisplayName: "باسلام",
    customerName: "سارا احمدی",
    totalAmount: 480000,
    placedAt: "2026-08-01T09:12:00Z",
    trackingCode: null,
    shippedAt: null,
    deliveredAt: null
  },
  {
    id: "demo-2",
    externalOrderId: "WC-2210",
    status: "processing",
    channelCode: "woocommerce",
    channelDisplayName: "ووکامرس",
    customerName: "رضا محمدی",
    totalAmount: 1250000,
    placedAt: "2026-08-01T07:40:00Z",
    trackingCode: null,
    shippedAt: null,
    deliveredAt: null
  },
  {
    id: "demo-3",
    externalOrderId: "IG-DM-77",
    status: "shipped",
    channelCode: "instagram",
    channelDisplayName: "اینستاگرام (دستی)",
    customerName: "مریم کریمی",
    totalAmount: 320000,
    placedAt: "2026-07-31T18:05:00Z",
    trackingCode: "IR-778812",
    shippedAt: "2026-07-31T19:00:00Z",
    deliveredAt: null
  },
  {
    id: "demo-4",
    externalOrderId: "BAS-1039",
    status: "delivered",
    channelCode: "basalam",
    channelDisplayName: "باسلام",
    customerName: "امیر توکلی",
    totalAmount: 610000,
    placedAt: "2026-07-30T11:20:00Z",
    trackingCode: "IR-778301",
    shippedAt: "2026-07-30T15:00:00Z",
    deliveredAt: "2026-07-31T10:00:00Z"
  }
];

export const demoReplenishment: ReplenishmentSuggestion[] = [
  {
    skuId: "demo-sku-1",
    internalCode: "NK-RN-BK-40",
    canonicalTitle: "کتونی رانینگ مشکی ۴۰",
    quantityOnHand: 2,
    lowStockThreshold: 3,
    unitsSold: 34,
    onOrder: 0,
    avgDailySales: 1.13,
    daysOfCover: 1.8,
    suggestedQty: 40
  },
  {
    skuId: "demo-sku-2",
    internalCode: "BAG-LT-01",
    canonicalTitle: "کیف چرم طبیعی",
    quantityOnHand: 0,
    lowStockThreshold: 2,
    unitsSold: 9,
    onOrder: 5,
    avgDailySales: 0.3,
    daysOfCover: 0,
    suggestedQty: 12
  }
];

export const demoCriticalStock: CriticalStockItem[] = [
  { skuId: "demo-sku-1", quantityOnHand: 2, lowStockThreshold: 3, internalCode: "NK-RN-BK-40", canonicalTitle: "کتونی رانینگ مشکی ۴۰" },
  { skuId: "demo-sku-2", quantityOnHand: 0, lowStockThreshold: 2, internalCode: "BAG-LT-01", canonicalTitle: "کیف چرم طبیعی" },
  { skuId: "demo-sku-tea", quantityOnHand: 0, lowStockThreshold: 4, internalCode: "TEA-01", canonicalTitle: "چای بهارنارنج" }
];

export const demoConnections: ChannelConnection[] = [
  { id: "demo-woo", code: "woocommerce", displayName: "ووکامرس", status: "error", lastSyncedAt: "2026-08-01T06:10:00Z", lastError: "آخرین همگام‌سازی ناموفق بود؛ کلید دسترسی کانال را بررسی کنید." },
  { id: "demo-basalam", code: "basalam", displayName: "باسلام", status: "active", lastSyncedAt: "2026-08-01T08:45:00Z", lastError: null },
  { id: "demo-instagram", code: "instagram", displayName: "اینستاگرام (دستی)", status: "active", lastSyncedAt: "2026-08-01T09:00:00Z", lastError: null }
];

export const demoSalesReport: SalesReport = {
  byChannel: [
    { channelCode: "woocommerce", channelDisplayName: "ووکامرس", orderCount: 41, totalAmount: 48900000 },
    { channelCode: "basalam", channelDisplayName: "باسلام", orderCount: 52, totalAmount: 36400000 },
    { channelCode: "instagram", channelDisplayName: "اینستاگرام (دستی)", orderCount: 35, totalAmount: 21750000 }
  ],
  byStatus: [
    { status: "delivered", orderCount: 96 },
    { status: "shipped", orderCount: 14 },
    { status: "processing", orderCount: 9 },
    { status: "new", orderCount: 6 },
    { status: "returned", orderCount: 3 }
  ]
};

export const demoReturns: ReturnRequest[] = [
  {
    id: "demo-return-1",
    orderId: "BAS-1031",
    status: "received",
    reason: "سایز کفش بزرگ‌تر از حد انتظار بود",
    createdAt: "2026-07-30T12:15:00Z",
    items: [{ orderItemId: "demo-return-item-1", skuId: "demo-sku-1", quantity: 1, restock: true }]
  },
  {
    id: "demo-return-2",
    orderId: "WC-2195",
    status: "received",
    reason: "بسته‌بندی آسیب‌دیده",
    createdAt: "2026-07-28T16:40:00Z",
    items: [{ orderItemId: "demo-return-item-2", skuId: "demo-sku-tea", quantity: 2, restock: false }]
  }
];

export const demoSyncErrors: SyncConnectionError[] = [
  { channelConnectionId: "demo-woo", channelCode: "woocommerce", channelDisplayName: "ووکامرس", lastError: "آخرین همگام‌سازی ناموفق بود.", updatedAt: "2026-08-01T06:10:00Z" }
];

export const demoListingHealth: ListingHealthSummary = {
  totalListings: 3,
  healthy: 0,
  withErrors: 2,
  withWarnings: 1,
  items: [
    {
      channelListingId: "demo-tea", channelCode: "basalam", channelDisplayName: "باسلام",
      externalProductId: "NR-TEA-01", skuId: "demo-sku-tea", internalCode: "TEA-01", canonicalTitle: "چای بهارنارنج",
      isActive: true, channelStock: 5, channelPrice: null, quantityOnHand: 0,
      lastSyncedAt: "2026-08-01T07:00:00Z", issues: ["stock_mismatch", "active_out_of_stock"], severity: "error"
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
      lastSyncedAt: "2026-08-01T07:00:00Z", issues: ["inactive_with_stock"], severity: "warning"
    }
  ]
};

export const demoVelocity: VelocityReport = {
  windowDays: 30,
  items: [
    { skuId: "demo-sku-1", internalCode: "NK-RN-BK-40", canonicalTitle: "کتونی رانینگ مشکی ۴۰", quantityOnHand: 2, unitsSold: 34, revenue: 27200000, avgDailySales: 1.13, daysOfCover: 1.8, status: "fast" },
    { skuId: "demo-sku-tea", internalCode: "TEA-01", canonicalTitle: "چای بهارنارنج", quantityOnHand: 0, unitsSold: 18, revenue: 4320000, avgDailySales: 0.6, daysOfCover: 0, status: "fast" },
    { skuId: "demo-sku-2", internalCode: "BAG-LT-01", canonicalTitle: "کیف چرم طبیعی", quantityOnHand: 0, unitsSold: 9, revenue: 8100000, avgDailySales: 0.3, daysOfCover: 0, status: "dead" },
    { skuId: "demo-sku-mug", internalCode: "MUG-06", canonicalTitle: "فنجان سفالی", quantityOnHand: 12, unitsSold: 4, revenue: 1120000, avgDailySales: 0.13, daysOfCover: 90, status: "slow" }
  ]
};

export const demoCustomers: CustomerInsights = {
  totalCustomers: 12,
  repeatCustomers: 4,
  repeatRate: 33,
  topCustomers: [
    { name: "سارا احمدی", phone: "0912•••4012", orderCount: 4, totalSpent: 2480000, lastOrderAt: "2026-08-01T09:12:00Z", isRepeat: true },
    { name: "رضا محمدی", phone: "0919•••8830", orderCount: 3, totalSpent: 3150000, lastOrderAt: "2026-08-01T07:40:00Z", isRepeat: true },
    { name: "مریم کریمی", phone: "0935•••1197", orderCount: 1, totalSpent: 320000, lastOrderAt: "2026-07-31T18:05:00Z", isRepeat: false }
  ]
};

export const demoPurchaseOrders: PurchaseOrder[] = [
  {
    id: "demo-po-1",
    supplierName: "بازرگانی نارنج",
    status: "partially_received",
    expectedAt: "2026-08-05T00:00:00Z",
    notes: null,
    createdAt: "2026-07-29T09:00:00Z",
    items: [
      { id: "demo-po-item-1", skuId: "demo-sku-1", internalCode: "NK-RN-BK-40", canonicalTitle: "کتونی رانینگ مشکی ۴۰", quantityOrdered: 40, quantityReceived: 10, unitCost: 720000 }
    ]
  }
];
