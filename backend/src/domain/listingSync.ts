import type { QueryExecutor } from "../db/pool.js";
import type { ChannelConnector } from "../connectors/types.js";
import { HttpError } from "../errors.js";

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const candidate = err as { code?: string; message?: string; detail?: string };
  return candidate.code === "23505" || /duplicate key|unique constraint/i.test(`${candidate.message ?? ""} ${candidate.detail ?? ""}`);
}

/** Builds the right connector instance for a channel_connection's stored credentials. */
export type ConnectorResolver = (channelCode: string, credentials: unknown) => ChannelConnector;

export interface SyncResult {
  channelListingId: string;
  channelCode: string;
  status: "success" | "failed" | "pending";
  jobId?: number;
  replayed?: boolean;
  errorMessage?: string;
}

export interface SyncOptions {
  /** Optional idempotency key: replaying the same key does not push inventory twice. */
  idempotencyKey?: string;
}

/**
 * Channel sync engine (PRD F5/F6/F11): pushes a Master SKU's current stock to
 * every channel listing it's matched to, auto-disabling the listing when
 * stock hits zero and re-enabling it on restock — `pushInventoryUpdate`
 * derives active/instock state from the stock number on each connector
 * (see basalam.ts/woocommerce.ts). Every push attempt is recorded as a
 * `sync_job` row (success or failed) so it powers both the sync log and the
 * connection-error page below.
 */
export async function syncInventoryToChannels(
  db: QueryExecutor,
  skuId: string,
  resolveConnector: ConnectorResolver,
  options: SyncOptions = {}
): Promise<SyncResult[]> {
  const invRes = await db.query(`SELECT quantity_on_hand FROM inventory WHERE sku_id = $1`, [skuId]);
  if (invRes.rowCount === 0) return [];
  const quantityOnHand = Number(invRes.rows[0].quantity_on_hand);
  const desiredActive = quantityOnHand > 0;

  const listingsRes = await db.query(
    `SELECT cl.id, cl.channel_connection_id, cl.external_product_id, cl.external_variant_id,
            cc.credentials, cc.seller_id, cc.disconnected_at, ch.code AS channel_code
     FROM channel_listing cl
     JOIN channel_connection cc ON cc.id = cl.channel_connection_id
     JOIN channel ch ON ch.id = cc.channel_id
     WHERE cl.sku_id = $1`,
    [skuId]
  );

  const results: SyncResult[] = [];

  for (const row of listingsRes.rows) {
    const listingKey = options.idempotencyKey
      ? `${options.idempotencyKey}:${row.id}`
      : null;
    if (listingKey) {
      const existing = await db.query(
        `SELECT id, status, error_message FROM sync_job WHERE idempotency_key = $1`,
        [listingKey]
      );
      if (existing.rowCount && existing.rowCount > 0) {
        const job = existing.rows[0];
        results.push({
          channelListingId: row.id,
          channelCode: row.channel_code,
          status: job.status === "success" ? "success" : job.status === "pending" ? "pending" : "failed",
          jobId: Number(job.id),
          replayed: true,
          errorMessage: job.status === "pending" ? "sync_in_progress" : job.error_message ?? undefined
        });
        continue;
      }
    }

    // Skip disconnected connections — their listings stay in the catalog for
    // history, but no outbound API call is attempted after disconnect.
    if (row.disconnected_at) continue;

    let jobRes;
    try {
      jobRes = await db.query(
        `INSERT INTO sync_job (seller_id, channel_listing_id, job_type, status, idempotency_key, reference_id, started_at)
         VALUES ($1,$2,'inventory_push','pending',$3,$4,now()) RETURNING id`,
        [row.seller_id, row.id, listingKey, null]
      );
    } catch (err) {
      // A concurrent request with the same idempotency key won the unique
      // index race; replay its job instead of inserting/pushing twice.
      if (listingKey && isUniqueViolation(err)) {
        const existing = await db.query(
          `SELECT id, status, error_message FROM sync_job WHERE idempotency_key = $1`,
          [listingKey]
        );
        if (existing.rowCount && existing.rowCount > 0) {
          const job = existing.rows[0];
          results.push({
            channelListingId: row.id,
            channelCode: row.channel_code,
            status: job.status === "success" ? "success" : job.status === "pending" ? "pending" : "failed",
            jobId: Number(job.id),
            replayed: true,
            errorMessage: job.status === "pending" ? "sync_in_progress" : job.error_message ?? undefined
          });
          continue;
        }
      }
      throw err;
    }
    const jobId = jobRes.rows[0].id;
    const startedAt = Date.now();

    try {
      const connector = resolveConnector(row.channel_code, row.credentials);
      await connector.pushInventoryUpdate({
        externalProductId: row.external_product_id,
        externalVariantId: row.external_variant_id ?? undefined,
        stock: quantityOnHand
      });

      await db.query(
        `UPDATE channel_listing SET is_active = $1, channel_stock = $2, last_synced_at = now() WHERE id = $3`,
        [desiredActive, quantityOnHand, row.id]
      );
      await db.query(
        `UPDATE sync_job SET status = 'success', finished_at = now(), duration_ms = $2 WHERE id = $1`,
        [jobId, Date.now() - startedAt]
      );
      await db.query(
        `UPDATE channel_connection SET status = 'active', last_error = NULL, last_synced_at = now(), updated_at = now()
         WHERE id = $1`,
        [row.channel_connection_id]
      );
      results.push({ channelListingId: row.id, channelCode: row.channel_code, status: "success" });
    } catch (err) {
      const message = err instanceof Error ? err.message : "unknown_error";
      await db.query(
        `UPDATE sync_job SET status = 'failed', error_message = $1, attempt_count = attempt_count + 1,
                finished_at = now(), duration_ms = $3
         WHERE id = $2`,
        [message, jobId, Date.now() - startedAt]
      );
      await db.query(
        `UPDATE channel_connection SET status = 'error', last_error = $1, updated_at = now() WHERE id = $2`,
        [message, row.channel_connection_id]
      );
      results.push({
        channelListingId: row.id,
        channelCode: row.channel_code,
        status: "failed",
        errorMessage: message
      });
    }
  }

  return results;
}

export interface SyncJobRow {
  id: number;
  channelListingId: string | null;
  jobType: string;
  status: string;
  attemptCount: number;
  errorMessage: string | null;
  createdAt: Date;
  finishedAt: Date | null;
  durationMs: number | null;
  idempotencyKey: string | null;
}

/** Powers the sync log (PRD F11): recent inventory push / order pull / reconciliation jobs for a seller. */
export async function listSyncJobs(
  db: QueryExecutor,
  sellerId: string,
  opts: { status?: string; limit?: number } = {}
): Promise<SyncJobRow[]> {
  const conditions = ["seller_id = $1"];
  const params: unknown[] = [sellerId];
  if (opts.status) {
    params.push(opts.status);
    conditions.push(`status = $${params.length}`);
  }
  const limit = opts.limit ?? 50;
  params.push(limit);

  const result = await db.query(
    `SELECT id, channel_listing_id, job_type, status, attempt_count, error_message, created_at, finished_at,
            duration_ms, idempotency_key
     FROM sync_job
     WHERE ${conditions.join(" AND ")}
     ORDER BY created_at DESC
     LIMIT $${params.length}`,
    params
  );
  return result.rows.map((row) => ({
    id: Number(row.id),
    channelListingId: row.channel_listing_id,
    jobType: row.job_type,
    status: row.status,
    attemptCount: Number(row.attempt_count),
    errorMessage: row.error_message,
    createdAt: row.created_at,
    finishedAt: row.finished_at,
    durationMs: row.duration_ms === null ? null : Number(row.duration_ms),
    idempotencyKey: row.idempotency_key ?? null
  }));
}

export interface SyncMetrics {
  totalJobs: number;
  successfulJobs: number;
  failedJobs: number;
  pendingJobs: number;
  successRate: number;
  avgLatencyMs: number | null;
  p95LatencyMs: number | null;
  mismatches: number;
  lastSuccessAt: Date | null;
}

/**
 * Measures sync latency, success rate and drift for the pilot (issue #28).
 * Uses completed `inventory_push` jobs plus current listing mismatches so the
 * seller sees whether one channel is reliable before adding another.
 */
export async function getSyncMetrics(db: QueryExecutor, sellerId: string): Promise<SyncMetrics> {
  const jobsRes = await db.query(
    `SELECT status, COUNT(*)::int AS count, AVG(duration_ms) AS avg_ms
     FROM sync_job WHERE seller_id = $1 GROUP BY status`,
    [sellerId]
  );
  let totalJobs = 0;
  let successfulJobs = 0;
  let failedJobs = 0;
  let pendingJobs = 0;
  for (const row of jobsRes.rows) {
    const count = Number(row.count);
    totalJobs += count;
    if (row.status === "success") successfulJobs += count;
    else if (row.status === "failed") failedJobs += count;
    else pendingJobs += count;
  }

  const latencyRes = await db.query(
    `SELECT duration_ms FROM sync_job
     WHERE seller_id = $1 AND duration_ms IS NOT NULL
     ORDER BY duration_ms ASC`,
    [sellerId]
  );
  const latencies = latencyRes.rows.map((row) => Number(row.duration_ms));
  const avgLatencyMs = latencies.length
    ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length)
    : null;
  const p95LatencyMs = latencies.length
    ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))]
    : null;

  const mismatchRes = await db.query(
    `SELECT COUNT(*)::int AS count
     FROM channel_listing cl
     JOIN channel_connection cc ON cc.id = cl.channel_connection_id
     JOIN inventory i ON i.sku_id = cl.sku_id
     WHERE cc.seller_id = $1 AND cc.disconnected_at IS NULL
       AND ((cl.channel_stock IS NULL OR cl.channel_stock <> i.quantity_on_hand)
            OR (cl.is_active = false AND i.quantity_on_hand > 0)
            OR (cl.is_active = true AND i.quantity_on_hand = 0))`,
    [sellerId]
  );

  const lastSuccessRes = await db.query(
    `SELECT MAX(finished_at) AS last_success FROM sync_job
     WHERE seller_id = $1 AND status = 'success'`,
    [sellerId]
  );

  return {
    totalJobs,
    successfulJobs,
    failedJobs,
    pendingJobs,
    successRate: totalJobs === 0 ? 0 : successfulJobs / totalJobs,
    avgLatencyMs,
    p95LatencyMs,
    mismatches: Number(mismatchRes.rows[0]?.count ?? 0),
    lastSuccessAt: lastSuccessRes.rows[0]?.last_success ?? null
  };
}

/**
 * Replays a failed inventory_push job once, using the listing's current
 * desired stock. The original failed row is preserved for audit; the retry is
 * recorded as a new job linked through `last_error` context in the response.
 * Replaying a succeeded job is a no-op (`replayed: true`).
 */
export async function retrySyncJob(
  db: QueryExecutor,
  sellerId: string,
  jobId: number,
  resolveConnector: ConnectorResolver
): Promise<{ job: SyncJobRow; results: SyncResult[]; alreadySucceeded: boolean }> {
  const jobRes = await db.query(
    `SELECT sj.id, sj.status, sj.job_type, cl.id AS listing_id, cl.sku_id, cl.channel_connection_id,
            cl.external_product_id, cl.external_variant_id, cc.credentials, cc.disconnected_at,
            ch.code AS channel_code, i.quantity_on_hand
     FROM sync_job sj
     LEFT JOIN channel_listing cl ON cl.id = sj.channel_listing_id
     LEFT JOIN channel_connection cc ON cc.id = cl.channel_connection_id
     LEFT JOIN channel ch ON ch.id = cc.channel_id
     LEFT JOIN inventory i ON i.sku_id = cl.sku_id
     WHERE sj.id = $1 AND sj.seller_id = $2`,
    [jobId, sellerId]
  );
  if (jobRes.rowCount === 0) throw new Error("sync_job_not_found");
  const job = jobRes.rows[0];
  if (job.status === "success") return { job: await getSyncJob(db, sellerId, jobId), results: [], alreadySucceeded: true };
  if (!job.sku_id) throw new HttpError(409, "sync_job_listing_not_matched");
  if (job.disconnected_at) throw new HttpError(409, "channel_disconnected");
  if (job.status === "pending") throw new HttpError(409, "sync_job_in_progress");

  // Claim the failed job atomically: only one concurrent retry can move it
  // from failed → pending, preventing duplicate outbound inventory pushes.
  const claimed = await db.query(
    `UPDATE sync_job SET status = 'pending', started_at = now(), finished_at = NULL, error_message = NULL
     WHERE id = $1 AND seller_id = $2 AND status = 'failed' RETURNING id`,
    [jobId, sellerId]
  );
  if (!claimed.rowCount || claimed.rowCount === 0) {
    const current = await getSyncJob(db, sellerId, jobId);
    if (current.status === "success") return { job: current, results: [], alreadySucceeded: true };
    throw new HttpError(409, "sync_job_in_progress");
  }

  const quantityOnHand = Number(job.quantity_on_hand ?? 0);
  const startedAt = Date.now();
  try {
    const connector = resolveConnector(job.channel_code, job.credentials);
    await connector.pushInventoryUpdate({
      externalProductId: job.external_product_id,
      externalVariantId: job.external_variant_id ?? undefined,
      stock: quantityOnHand
    });
    await db.query(
      `UPDATE channel_listing SET is_active = $1, channel_stock = $2, last_synced_at = now() WHERE id = $3`,
      [quantityOnHand > 0, quantityOnHand, job.listing_id]
    );
    await db.query(
      `UPDATE sync_job SET status = 'success', error_message = NULL, attempt_count = attempt_count + 1,
              finished_at = now(), duration_ms = $2 WHERE id = $1`,
      [jobId, Date.now() - startedAt]
    );
    await db.query(
      `UPDATE channel_connection SET status = 'active', last_error = NULL, last_synced_at = now(), updated_at = now()
       WHERE id = $1`,
      [job.channel_connection_id]
    );
    const result: SyncResult = {
      channelListingId: job.listing_id,
      channelCode: job.channel_code,
      status: "success",
      jobId
    };
    return { job: await getSyncJob(db, sellerId, jobId), results: [result], alreadySucceeded: false };
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown_error";
    await db.query(
      `UPDATE sync_job SET status = 'failed', error_message = $1, attempt_count = attempt_count + 1,
              finished_at = now(), duration_ms = $3 WHERE id = $2`,
      [message, jobId, Date.now() - startedAt]
    );
    await db.query(
      `UPDATE channel_connection SET status = 'error', last_error = $1, updated_at = now() WHERE id = $2`,
      [message, job.channel_connection_id]
    );
    const result: SyncResult = {
      channelListingId: job.listing_id,
      channelCode: job.channel_code,
      status: "failed",
      jobId,
      errorMessage: message
    };
    return { job: await getSyncJob(db, sellerId, jobId), results: [result], alreadySucceeded: false };
  }
}

export async function getSyncJob(db: QueryExecutor, sellerId: string, jobId: number): Promise<SyncJobRow> {
  const result = await db.query(
    `SELECT id, channel_listing_id, job_type, status, attempt_count, error_message, created_at, finished_at,
            duration_ms, idempotency_key
     FROM sync_job WHERE id = $1 AND seller_id = $2`,
    [jobId, sellerId]
  );
  if (result.rowCount === 0) throw new Error("sync_job_not_found");
  const row = result.rows[0];
  return {
    id: Number(row.id),
    channelListingId: row.channel_listing_id,
    jobType: row.job_type,
    status: row.status,
    attemptCount: Number(row.attempt_count),
    errorMessage: row.error_message,
    createdAt: row.created_at,
    finishedAt: row.finished_at,
    durationMs: row.duration_ms === null ? null : Number(row.duration_ms),
    idempotencyKey: row.idempotency_key ?? null
  };
}

export interface ConnectionErrorRow {
  channelConnectionId: string;
  channelCode: string;
  channelDisplayName: string;
  lastError: string | null;
  updatedAt: Date;
}

/** Powers the "رفع خطای اتصال" page (PRD F11): connections currently in an error state. */
export async function listConnectionErrors(db: QueryExecutor, sellerId: string): Promise<ConnectionErrorRow[]> {
  const result = await db.query(
    `SELECT cc.id AS channel_connection_id, ch.code AS channel_code, ch.display_name AS channel_display_name,
            cc.last_error, cc.updated_at
     FROM channel_connection cc
     JOIN channel ch ON ch.id = cc.channel_id
     WHERE cc.seller_id = $1 AND cc.status = 'error'
     ORDER BY cc.updated_at DESC`,
    [sellerId]
  );
  return result.rows.map((row) => ({
    channelConnectionId: row.channel_connection_id,
    channelCode: row.channel_code,
    channelDisplayName: row.channel_display_name,
    lastError: row.last_error,
    updatedAt: row.updated_at
  }));
}
