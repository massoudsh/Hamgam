"use client";

import { useCallback, useEffect, useState } from "react";
import type { ApiClient } from "@/lib/apiClient";
import type { ChannelConnection, SyncJobRow, SyncMetrics } from "@/lib/types";
import { connectionStatusLabel, syncErrorCopy } from "@/lib/syncErrors";

interface SyncHealthPanelProps {
  client: ApiClient;
  connections: ChannelConnection[];
  isDemo: boolean;
  onRefresh: () => void;
}

function formatPercent(value: number): string {
  return `${Math.round(value * 100).toLocaleString("fa-IR")}٪`;
}

export function SyncHealthPanel({ client, connections, isDemo, onRefresh }: SyncHealthPanelProps) {
  const [metrics, setMetrics] = useState<SyncMetrics | null>(null);
  const [jobs, setJobs] = useState<SyncJobRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyJobId, setBusyJobId] = useState<number | null>(null);
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [confirmReconcile, setConfirmReconcile] = useState(false);
  const [reconcileSummary, setReconcileSummary] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (isDemo) {
      setMetrics(null);
      setJobs([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [metricsResult, jobsResult] = await Promise.all([
        client.getSyncMetrics(),
        client.getSyncJobs()
      ]);
      setMetrics(metricsResult.demo ? null : metricsResult.data);
      setJobs(jobsResult.demo ? [] : jobsResult.data);
    } finally {
      setLoading(false);
    }
  }, [client, isDemo]);

  useEffect(() => {
    void load();
  }, [load]);

  const failedJobs = jobs.filter((job) => job.status === "failed");

  async function retryJob(job: SyncJobRow) {
    setBusyJobId(job.id);
    setMessage(null);
    setError(null);
    try {
      const result = await client.retrySyncJob(job.id);
      if (result.job.status === "success") {
        setMessage("همگام‌سازی با موفقیت تکرار شد.");
      } else {
        const copy = syncErrorCopy(result.job.errorMessage);
        setError(`${copy.title}؛ ${copy.guidance}`);
      }
      await load();
      onRefresh();
    } catch (err) {
      const copy = syncErrorCopy(err instanceof Error ? err.message : null);
      setError(`${copy.title}؛ ${copy.guidance}`);
    } finally {
      setBusyJobId(null);
    }
  }

  async function retryAllFailed() {
    setConfirmBulk(false);
    setMessage("در حال تلاش دوباره برای موارد ناموفق…");
    for (const job of failedJobs) {
      // Sequential retries avoid hammering the channel and keep each result auditable.
      // The backend also enforces one in-flight claim per job.
      // eslint-disable-next-line no-await-in-loop
      await retryJob(job);
    }
  }

  async function reconcile(apply: boolean) {
    setConfirmReconcile(false);
    setMessage(null);
    setError(null);
    try {
      const result = await client.reconcileListings(apply);
      const driftCount = result.items.filter((item) => item.action !== "none").length;
      if (!apply) {
        setReconcileSummary(
          driftCount === 0
            ? "اختلافی بین موجودی اصلی و کانال‌ها پیدا نشد."
            : `${driftCount.toLocaleString("fa-IR")} مورد اختلاف پیدا شد. برای اصلاح، تأیید کنید.`
        );
      } else {
        setReconcileSummary(
          `${result.pushed.succeeded.toLocaleString("fa-IR")} مورد از ${result.pushed.attempted.toLocaleString("fa-IR")} مورد ارسال‌شده اصلاح شد.`
        );
        await load();
        onRefresh();
      }
    } catch (err) {
      const copy = syncErrorCopy(err instanceof Error ? err.message : null);
      setError(`${copy.title}؛ ${copy.guidance}`);
    }
  }

  const activeConnections = connections.filter((connection) => !connection.disconnectedAt && connection.status !== "disconnected");

  return (
    <section className="sync-health" id="sync-health" aria-labelledby="sync-health-title" aria-busy={loading}>
      <div className="section-heading">
        <div>
          <p className="eyebrow">پایداری همگام‌سازی</p>
          <h2 id="sync-health-title">سلامت همگام‌سازی</h2>
        </div>
        <div className="sync-health-actions">
          {!isDemo && (
            <button type="button" className="sync-secondary" onClick={() => void load()} disabled={loading}>
              بررسی دوباره
            </button>
          )}
        </div>
      </div>

      <p className="ops-intro">
        وضعیت ارسال موجودی به کانال‌ها را ببینید، خطاها را به زبان ساده بخوانید و فقط موارد ناموفق را دوباره تلاش کنید.
      </p>

      {isDemo && (
        <p className="panel-empty">
          در حالت نمایشی، آمار همگام‌سازی واقعی در دسترس نیست؛ پس از اتصال به سرویس، وضعیت این بخش نمایش داده می‌شود.
        </p>
      )}

      {!isDemo && loading && <p className="panel-empty" role="status">در حال دریافت وضعیت همگام‌سازی…</p>}

      {!isDemo && !loading && (
        <>
          {metrics && (
            <div className="ops-stats" aria-label="شاخص‌های همگام‌سازی">
              <div>
                <span>نرخ موفقیت</span>
                <strong>{formatPercent(metrics.successRate)}</strong>
              </div>
              <div className={metrics.failedJobs > 0 ? "ops-stat-bad" : "ops-stat-ok"}>
                <span>ناموفق</span>
                <strong>{metrics.failedJobs.toLocaleString("fa-IR")}</strong>
              </div>
              <div>
                <span>در صف</span>
                <strong>{metrics.pendingJobs.toLocaleString("fa-IR")}</strong>
              </div>
              <div className={metrics.mismatches > 0 ? "ops-stat-warn" : "ops-stat-ok"}>
                <span>اختلاف موجودی</span>
                <strong>{metrics.mismatches.toLocaleString("fa-IR")}</strong>
              </div>
              <div>
                <span>میانگین زمان ارسال</span>
                <strong>
                  {metrics.avgLatencyMs === null
                    ? "—"
                    : `${metrics.avgLatencyMs.toLocaleString("fa-IR")} م‌ث`}
                </strong>
              </div>
            </div>
          )}

          <div className="sync-health-connections">
            <h3 className="ops-subheading">وضعیت اتصال‌ها</h3>
            {activeConnections.length === 0 && connections.length === 0 ? (
              <p className="panel-empty">هنوز کانالی وصل نشده است؛ از راهنمای شروع سریع، اولین کانال را وصل کنید.</p>
            ) : (
              <ul className="sync-connection-list">
                {connections.map((connection) => {
                  const copy = syncErrorCopy(connection.lastError);
                  const disconnected = Boolean(connection.disconnectedAt) || connection.status === "disconnected";
                  return (
                    <li key={connection.id}>
                      <div>
                        <strong>{connection.displayName}</strong>
                        <p>{disconnected ? "برای همگام‌سازی دوباره، این کانال را وصل کنید." : copy.title}</p>
                        {!disconnected && connection.lastError && <small>{copy.guidance}</small>}
                      </div>
                      <span className={`connection-status connection-status-${disconnected ? "disconnected" : connection.status}`}>
                        {connectionStatusLabel(connection.status, connection.disconnectedAt)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {failedJobs.length > 0 && (
            <div className="sync-failed-jobs">
              <div className="section-heading">
                <h3 className="ops-subheading">موارد ناموفق</h3>
                {failedJobs.length > 1 && !confirmBulk && (
                  <button type="button" className="sync-secondary" onClick={() => setConfirmBulk(true)}>
                    تلاش دوباره برای همهٔ ناموفق‌ها
                  </button>
                )}
              </div>
              {confirmBulk && (
                <div className="sync-confirm" role="alertdialog" aria-label="تأیید تلاش دوبارهٔ گروهی">
                  <p>
                    {failedJobs.length.toLocaleString("fa-IR")} مورد ناموفق به‌صورت تک‌به‌تک دوباره ارسال می‌شود. ادامه می‌دهید؟
                  </p>
                  <div className="ops-actions">
                    <button type="button" onClick={() => void retryAllFailed()} disabled={busyJobId !== null}>
                      تأیید و تلاش دوباره
                    </button>
                    <button type="button" className="ops-secondary" onClick={() => setConfirmBulk(false)}>
                      انصراف
                    </button>
                  </div>
                </div>
              )}
              <ul className="sync-job-list">
                {failedJobs.map((job) => {
                  const copy = syncErrorCopy(job.errorMessage);
                  return (
                    <li key={job.id}>
                      <div>
                        <strong>{copy.title}</strong>
                        <p>{copy.guidance}</p>
                        <small>
                          تلاش {job.attemptCount.toLocaleString("fa-IR")} · شناسهٔ کار {job.id.toLocaleString("fa-IR")}
                        </small>
                      </div>
                      <button
                        type="button"
                        onClick={() => void retryJob(job)}
                        disabled={busyJobId !== null}
                        aria-label={`تلاش دوباره برای کار ${job.id}`}
                      >
                        {busyJobId === job.id ? "در حال تلاش…" : "تلاش دوباره"}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="sync-reconcile">
            <h3 className="ops-subheading">تطبیق موجودی با کانال‌ها</h3>
            <p className="ops-intro">
              ابتدا فقط بررسی کنید تا اختلاف‌ها گزارش شوند؛ اصلاح خودکار فقط پس از تأیید شما ارسال می‌شود.
            </p>
            <div className="ops-actions">
              <button type="button" className="sync-secondary" onClick={() => void reconcile(false)}>
                بررسی اختلاف‌ها
              </button>
              {!confirmReconcile && (
                <button type="button" onClick={() => setConfirmReconcile(true)}>
                  اصلاح خودکار
                </button>
              )}
            </div>
            {confirmReconcile && (
              <div className="sync-confirm" role="alertdialog" aria-label="تأیید اصلاح اختلاف‌ها">
                <p>موجودی همهٔ آگهی‌های دارای اختلاف به کانال ارسال می‌شود. ادامه می‌دهید؟</p>
                <div className="ops-actions">
                  <button type="button" onClick={() => void reconcile(true)}>تأیید و اصلاح</button>
                  <button type="button" className="ops-secondary" onClick={() => setConfirmReconcile(false)}>
                    انصراف
                  </button>
                </div>
              </div>
            )}
            {reconcileSummary && (
              <p className="form-message form-message-ok" role="status">{reconcileSummary}</p>
            )}
          </div>

          {message && <p className="form-message form-message-ok" role="status">{message}</p>}
          {error && <p className="form-message form-message-error" role="alert">{error}</p>}
        </>
      )}
    </section>
  );
}
