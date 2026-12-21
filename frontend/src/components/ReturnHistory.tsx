import { formatDate } from "@/lib/format";
import { RETURN_STATUS_LABELS } from "@/lib/labels";
import type { ReturnRequest } from "@/lib/types";

interface ReturnHistoryProps {
  returns: ReturnRequest[];
}

export function ReturnHistory({ returns }: ReturnHistoryProps) {
  if (returns.length === 0) return null;

  return (
    <section className="return-history" aria-label="مرجوعی‌های اخیر">
      <div className="section-heading">
        <div>
          <p className="eyebrow">مرجوعی</p>
          <h2>مرجوعی‌های اخیر</h2>
        </div>
        <span className="result-count">{returns.length.toLocaleString("fa-IR")} درخواست</span>
      </div>
      <ul className="return-list">
        {returns.map((returned) => (
          <li key={returned.id}>
            <div>
              <strong>
                سفارش {returned.orderId}
                <span className="status-badge return-status">{RETURN_STATUS_LABELS[returned.status] ?? returned.status}</span>
              </strong>
              <p>{returned.reason ?? "بدون توضیح"} · {returned.items.length.toLocaleString("fa-IR")} قلم</p>
            </div>
            <time dateTime={returned.createdAt}>{formatDate(returned.createdAt)}</time>
          </li>
        ))}
      </ul>
    </section>
  );
}
