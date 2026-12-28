import { useState } from "react";
import { listingIssueLabels, type InboxIssue } from "@/lib/issueInbox";
import { syncErrorCopy } from "@/lib/syncErrors";

interface IssueInboxProps {
  issues: InboxIssue[];
  loading: boolean;
  demo: boolean;
  unavailable: string[];
  onRefresh: () => void;
}

const nextSteps = {
  unmatched: "شناسهٔ آگهی را با کد کالای اصلی مقایسه کنید و تطبیق را بررسی کنید.",
  stock_mismatch: "موجودی ثبت‌شده در کانال را با موجودی اصلی مقایسه کنید.",
  inactive_with_stock: "پیش از فعال‌سازی، وضعیت آگهی را در کانال بررسی کنید.",
  active_out_of_stock: "برای جلوگیری از فروش بیش از موجودی، وضعیت آگهی را در کانال بررسی کنید.",
  stale_sync: "وضعیت اتصال کانال و زمان آخرین همگام‌سازی را بررسی کنید."
};

export function IssueInbox({ issues, loading, demo, unavailable, onRefresh }: IssueInboxProps) {
  const [filter, setFilter] = useState<"all" | InboxIssue["kind"]>("all");
  const visible = issues.filter((issue) => filter === "all" || issue.kind === filter);
  return (
    <section className="issue-inbox" id="fix-today" aria-labelledby="fix-today-title" aria-busy={loading}>
      <div className="section-heading">
        <div><p className="eyebrow">پیگیری روزانه</p><h2 id="fix-today-title">نیازمند رسیدگی</h2></div>
        {demo && <span className="demo-badge">دادهٔ ساختگی</span>}
      </div>
      <p>خطاهای اتصال و مشکلات آگهی را یک‌جا ببینید. موارد فوری بالاتر نمایش داده می‌شوند.</p>
      <div className="issue-inbox-controls">
        <label>نوع مورد
          <select value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)}>
            <option value="all">همه</option>
            <option value="sync">خطای اتصال</option>
            <option value="listing">مشکل آگهی</option>
          </select>
        </label>
        {!demo && <button type="button" onClick={onRefresh} disabled={loading}>بررسی دوباره</button>}
      </div>
      <div role="status">
        {loading ? <p>در حال بررسی منابع…</p> : <>
          {unavailable.length > 0 && <p>دریافت نشد: {unavailable.join("، ")}. نتیجه ممکن است ناقص باشد.</p>}
          {visible.length > 0 ? <p>{visible.length.toLocaleString("fa-IR")} مورد برای بررسی</p> : (
            <p>{unavailable.length ? "در داده‌های دریافت‌شده موردی برای این فیلتر نیست." : "موردی برای این فیلتر پیدا نشد."}</p>
          )}
        </>}
      </div>
      {!loading && visible.length > 0 && (
        <ul className="issue-inbox-list">
          {visible.map((issue) => <li key={issue.id}>
            <details>
              <summary>
                <span className={`ops-chip ops-chip-${issue.severity}`}>{issue.severity === "error" ? "فوری" : "هشدار"}</span>
                <strong>{issue.kind === "sync" ? "خطای اتصال" : issue.source.canonicalTitle}</strong>
                <span>{issue.source.channelDisplayName}</span>
                {issue.kind === "listing" && <span>{issue.source.issues.map((code) => listingIssueLabels[code]).join("، ")}</span>}
              </summary>
              {issue.kind === "sync" ? <div className="issue-inbox-detail">
                {(() => {
                  const copy = syncErrorCopy(issue.source.lastError);
                  return <p><strong>{copy.title}</strong>؛ {copy.guidance}</p>;
                })()}
                <p>آخرین به‌روزرسانی: <time dateTime={issue.source.updatedAt}>{new Date(issue.source.updatedAt).toLocaleDateString("fa-IR-u-ca-persian")}</time></p>
                <a href="#sync-health">مشاهدهٔ سلامت همگام‌سازی و تلاش دوباره</a>
              </div> : <div className="issue-inbox-detail">
                <p>شناسهٔ آگهی: <bdi>{issue.source.externalProductId}</bdi>{issue.source.internalCode && <> · کد کالا: <bdi>{issue.source.internalCode}</bdi></>}</p>
                <p>موجودی اصلی: {issue.source.quantityOnHand?.toLocaleString("fa-IR") ?? "نامشخص"} · موجودی کانال: {issue.source.channelStock?.toLocaleString("fa-IR") ?? "نامشخص"}</p>
                <ul>{issue.source.issues.map((code) => <li key={code}>{nextSteps[code]}</li>)}</ul>
              </div>}
            </details>
          </li>)}
        </ul>
      )}
    </section>
  );
}
