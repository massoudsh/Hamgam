const longDate = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric", month: "short", day: "numeric" });
const shortDate = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { month: "short", day: "numeric" });
const numberFormat = new Intl.NumberFormat("fa-IR");

export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

export function formatToman(value: number): string {
  return `${numberFormat.format(value)} تومان`;
}

/** Persian (Jalali) calendar date, e.g. «۱۵ مرداد ۱۴۰۵». */
export function formatDate(value: string | Date): string {
  return longDate.format(new Date(value));
}

/** Compact Persian (Jalali) date without the year, e.g. «۱۵ مرداد». */
export function formatShortDate(value: string | Date): string {
  return shortDate.format(new Date(value));
}
