/** Single source of truth for status/channel wording across the dashboard. */
export const ORDER_STATUS_LABELS: Record<string, string> = {
  new: "جدید",
  processing: "در حال آماده‌سازی",
  shipped: "ارسال‌شده",
  delivered: "تحویل‌شده",
  returned: "مرجوع‌شده",
  cancelled: "لغوشده"
};

export const ORDER_STATUS_OPTIONS = [
  { value: "", label: "همه وضعیت‌ها" },
  { value: "new", label: ORDER_STATUS_LABELS.new },
  { value: "processing", label: ORDER_STATUS_LABELS.processing },
  { value: "shipped", label: ORDER_STATUS_LABELS.shipped },
  { value: "delivered", label: ORDER_STATUS_LABELS.delivered },
  { value: "returned", label: ORDER_STATUS_LABELS.returned },
  { value: "cancelled", label: ORDER_STATUS_LABELS.cancelled }
];

export const CHANNEL_OPTIONS = [
  { value: "", label: "همه کانال‌ها" },
  { value: "basalam", label: "باسلام" },
  { value: "woocommerce", label: "ووکامرس" },
  { value: "instagram", label: "اینستاگرام" }
];

export const PURCHASE_ORDER_STATUS_LABELS: Record<string, string> = {
  ordered: "در انتظار",
  partially_received: "تحویل جزئی",
  received: "تحویل کامل",
  cancelled: "لغوشده"
};

export const VELOCITY_STATUS_LABELS: Record<string, string> = {
  fast: "پرفروش",
  healthy: "متعادل",
  slow: "کند",
  dead: "راکد",
  idle: "بدون موجودی"
};

export const RETURN_STATUS_LABELS: Record<string, string> = {
  received: "ثبت‌شده",
  pending: "در انتظار",
  cancelled: "لغوشده"
};

export function orderStatusLabel(status: string): string {
  return ORDER_STATUS_LABELS[status] ?? status;
}
