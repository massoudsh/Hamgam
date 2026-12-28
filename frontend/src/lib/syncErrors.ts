export interface SyncErrorCopy {
  title: string;
  guidance: string;
  action: "retry" | "reconnect" | "wait";
}

/**
 * Translates raw connector/API error codes into seller-facing Persian copy.
 * The seller should never need to decode upstream HTTP or provider messages.
 */
export function syncErrorCopy(error: string | null | undefined): SyncErrorCopy {
  const raw = (error ?? "").trim();
  const value = raw.toLowerCase();
  if (!raw) {
    return {
      title: "همه‌چیز همگام است",
      guidance: "آخرین تغییرات موجودی و سفارش‌ها با موفقیت به کانال‌ها منتقل شده است.",
      action: "retry"
    };
  }
  if (value.includes("sync_job_in_progress") || value.includes("sync_in_progress")) {
    return {
      title: "همگام‌سازی همین حالا در حال انجام است",
      guidance: "کمی صبر کنید و پس از چند لحظه وضعیت را دوباره بررسی کنید.",
      action: "wait"
    };
  }
  if (value.includes("channel_disconnected")) {
    return {
      title: "این کانال قطع شده است",
      guidance: "برای ادامهٔ همگام‌سازی، کانال را دوباره وصل کنید.",
      action: "reconnect"
    };
  }
  if (
    value.includes("missing_credentials") ||
    value.includes("unknown_channel") ||
    value.includes("unauthorized") ||
    value.includes("forbidden") ||
    value.includes("401") ||
    value.includes("403") ||
    value.includes("invalid_api_key") ||
    value.includes("invalid key")
  ) {
    return {
      title: "دسترسی کانال تأیید نشد",
      guidance: "کلید یا توکن دسترسی کانال را تازه کنید و دوباره وصل شوید.",
      action: "reconnect"
    };
  }
  if (value.includes("rate") || value.includes("429") || value.includes("too many")) {
    return {
      title: "کانال موقتاً درخواست‌ها را محدود کرده است",
      guidance: "چند دقیقه صبر کنید و سپس دوباره تلاش کنید.",
      action: "wait"
    };
  }
  if (
    value.includes("timeout") ||
    value.includes("timed out") ||
    value.includes("network") ||
    value.includes("fetch") ||
    value.includes("econn") ||
    value.includes("etimedout") ||
    value.includes("enotfound")
  ) {
    return {
      title: "پاسخی از کانال نرسید",
      guidance: "اتصال اینترنت یا در دسترس بودن سایت کانال را بررسی کنید و دوباره تلاش کنید.",
      action: "retry"
    };
  }
  if (value.includes("listing_import_failed") || value.includes("order_import_failed")) {
    return {
      title: "دریافت اطلاعات از کانال کامل نشد",
      guidance: "دسترسی کلید کانال را بررسی کنید و دوباره تلاش کنید.",
      action: "reconnect"
    };
  }
  if (value.includes("sync_job_listing_not_matched")) {
    return {
      title: "این آگهی هنوز به کالای اصلی وصل نشده است",
      guidance: "ابتدا در بخش «نیازمند رسیدگی» آگهی را به کالای اصلی تطبیق دهید.",
      action: "retry"
    };
  }
  return {
    title: "همگام‌سازی این اتصال کامل نشد",
    guidance: "ابتدا دوباره تلاش کنید؛ اگر خطا تکرار شد، کلید دسترسی کانال را بررسی یا دوباره وصل کنید.",
    action: "retry"
  };
}

export function connectionStatusLabel(status: string, disconnectedAt?: string | null): string {
  if (disconnectedAt || status === "disconnected") return "قطع‌شده";
  if (status === "error") return "نیازمند بررسی";
  return "فعال";
}
