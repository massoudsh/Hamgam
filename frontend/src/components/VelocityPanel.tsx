import { formatNumber, formatToman } from "@/lib/format";
import { VELOCITY_STATUS_LABELS } from "@/lib/labels";
import type { VelocityReport } from "@/lib/types";

export function VelocityPanel({ report }: { report: VelocityReport }) {
  if (report.items.length === 0) {
    return <p className="panel-empty">دادهٔ فروشی برای تحلیل سرعت وجود ندارد.</p>;
  }

  return (
    <div className="ops-panel">
      <p className="ops-intro">سرعت فروش و روزهای باقی‌ماندهٔ موجودی در {formatNumber(report.windowDays)} روز گذشته.</p>
      <div className="ops-table-wrap">
        <table className="ops-table" aria-label="سرعت فروش کالاها">
          <thead>
            <tr><th>کالا</th><th>فروش</th><th>درآمد</th><th>موجودی</th><th>پوشش</th><th>وضعیت</th></tr>
          </thead>
          <tbody>
            {report.items.map((item) => (
              <tr key={item.skuId}>
                <td><strong>{item.canonicalTitle}</strong><small>{item.internalCode}</small></td>
                <td>{formatNumber(item.unitsSold)}</td>
                <td>{formatToman(item.revenue)}</td>
                <td>{formatNumber(item.quantityOnHand)}</td>
                <td>{item.daysOfCover === null ? "—" : `${formatNumber(item.daysOfCover)} روز`}</td>
                <td><span className={`ops-chip ops-chip-${item.status}`}>{VELOCITY_STATUS_LABELS[item.status] ?? item.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
