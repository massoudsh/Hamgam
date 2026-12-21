import { formatNumber, formatToman } from "@/lib/format";
import { orderStatusLabel } from "@/lib/labels";
import type { SalesReport as SalesReportData } from "@/lib/types";

interface SalesReportProps {
  report: SalesReportData;
}

export function SalesReport({ report }: SalesReportProps) {
  const isEmpty = report.byChannel.length === 0 && report.byStatus.length === 0;

  return (
    <section className="sales-report" id="reports" aria-label="گزارش فروش">
      <div className="section-heading">
        <div>
          <p className="eyebrow">گزارش‌ها</p>
          <h2>خلاصهٔ فروش</h2>
        </div>
      </div>
      {isEmpty ? <p className="panel-empty">هنوز گزارشی از فروش برای نمایش وجود ندارد.</p> : <div className="report-grid">
        <div>
          <h3>فروش به تفکیک کانال</h3>
          <ul className="report-list">
            {report.byChannel.map((channel) => (
              <li key={channel.channelCode}>
                <span>{channel.channelDisplayName}</span>
                <strong>{formatToman(channel.totalAmount)}</strong>
                <small>{formatNumber(channel.orderCount)} سفارش</small>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3>وضعیت سفارش‌ها</h3>
          <ul className="report-list">
            {report.byStatus.map((status) => (
              <li key={status.status}>
                <span>{orderStatusLabel(status.status)}</span>
                <strong>{formatNumber(status.orderCount)}</strong>
                <small>سفارش</small>
              </li>
            ))}
          </ul>
        </div>
      </div>}
    </section>
  );
}
