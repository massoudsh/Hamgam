import { formatDate, formatNumber, formatToman } from "@/lib/format";
import type { CustomerInsights } from "@/lib/types";

export function CustomersPanel({ insights }: { insights: CustomerInsights }) {
  if (insights.totalCustomers === 0) {
    return <p className="panel-empty">هنوز مشتری‌ای ثبت نشده است.</p>;
  }

  return (
    <div className="ops-panel">
      <div className="ops-stats">
        <div><span>مشتریان</span><strong>{formatNumber(insights.totalCustomers)}</strong></div>
        <div><span>خرید تکراری</span><strong>{formatNumber(insights.repeatCustomers)}</strong></div>
        <div className="ops-stat-ok"><span>نرخ بازگشت</span><strong>{formatNumber(insights.repeatRate)}٪</strong></div>
      </div>
      <div className="ops-table-wrap">
        <table className="ops-table" aria-label="مشتریان برتر">
          <thead>
            <tr><th>مشتری</th><th>سفارش</th><th>مجموع خرید</th><th>آخرین خرید</th></tr>
          </thead>
          <tbody>
            {insights.topCustomers.map((customer, index) => (
              <tr key={`${customer.phone ?? customer.name}-${index}`}>
                <td>
                  <strong>{customer.name ?? "بدون نام"}</strong>
                  <small className="order-id">{customer.phone ?? "—"}</small>
                </td>
                <td>
                  {formatNumber(customer.orderCount)}
                  {customer.isRepeat && <span className="ops-chip ops-chip-ok">تکراری</span>}
                </td>
                <td>{formatToman(customer.totalSpent)}</td>
                <td><time dateTime={customer.lastOrderAt}>{formatDate(customer.lastOrderAt)}</time></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
