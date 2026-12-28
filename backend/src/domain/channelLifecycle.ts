import type { QueryExecutor } from "../db/pool.js";
import { syncInventoryToChannels, type ConnectorResolver } from "./listingSync.js";
import { createOrder } from "./orders.js";
import { ConflictError, HttpError, NotFoundError } from "../errors.js";
import type { ChannelConnector, NormalizedListing, NormalizedOrderEvent } from "../connectors/types.js";

export interface ChannelMetadataRow {
  id: number;
  code: string;
  displayName: string;
  supportsWebhook: boolean;
  credentialFields: string[];
  permissionsNote: string;
}

const CHANNEL_SETUP: Record<string, { credentialFields: string[]; permissionsNote: string }> = {
  woocommerce: {
    credentialFields: ["siteUrl", "consumerKey", "consumerSecret"],
    permissionsNote:
      "یک کلید REST با دسترسی Read/Write به محصولات و سفارش‌ها بسازید. آدرس سایت باید با https و بدون اسلش انتهایی باشد."
  },
  basalam: {
    credentialFields: ["accessToken"],
    permissionsNote:
      "توکن دسترسی API باسلام به محصولات و سفارش‌ها نیاز دارد. مسیرهای REST باید پیش از استفادهٔ تولیدی با حساب آزمایشی تأیید شوند."
  },
  instagram: {
    credentialFields: [],
    permissionsNote: "اتصال دستی است؛ سفارش‌ها از فرم «ثبت دستی» وارد می‌شوند و همگام‌سازی موجودی انجام نمی‌شود."
  }
};

export async function listChannelCatalog(db: QueryExecutor): Promise<ChannelMetadataRow[]> {
  const result = await db.query(
    `SELECT id, code, display_name, supports_webhook FROM channel ORDER BY display_name`
  );
  return result.rows.map((row) => {
    const setup = CHANNEL_SETUP[row.code] ?? { credentialFields: [], permissionsNote: "" };
    return {
      id: Number(row.id),
      code: row.code,
      displayName: row.display_name,
      supportsWebhook: Boolean(row.supports_webhook),
      credentialFields: setup.credentialFields,
      permissionsNote: setup.permissionsNote
    };
  });
}

export interface UpsertConnectionInput {
  sellerId: string;
  channelCode: string;
  credentials: Record<string, unknown>;
}

export interface ConnectionSummary {
  id: string;
  code: string;
  displayName: string;
  status: string;
  lastSyncedAt: Date | null;
  lastError: string | null;
  disconnectedAt: Date | null;
  configured: boolean;
}

function validateCredentials(channelCode: string, credentials: Record<string, unknown>): string[] {
  const setup = CHANNEL_SETUP[channelCode];
  if (!setup) throw new HttpError(400, "unknown_channel");
  const missing = setup.credentialFields.filter((field) => {
    const value = credentials[field];
    return typeof value !== "string" || value.trim().length === 0;
  });
  if (missing.length > 0) throw new HttpError(400, `missing_credentials:${missing.join(",")}`);
  return setup.credentialFields;
}

/**
 * Connects (or re-activates) a seller's channel. Credentials are kept in
 * `channel_connection.credentials` exactly as before; the API never returns
 * them. Reconnecting a previously disconnected channel clears `disconnected_at`
 * and resets its status so sync can resume.
 */
export async function connectChannel(
  db: QueryExecutor,
  input: UpsertConnectionInput
): Promise<ConnectionSummary> {
  validateCredentials(input.channelCode, input.credentials);
  const channelRes = await db.query(`SELECT id FROM channel WHERE code = $1`, [input.channelCode]);
  if (channelRes.rowCount === 0) throw new HttpError(400, "unknown_channel");
  const channelId = channelRes.rows[0].id;

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query(
      `SELECT id FROM channel_connection WHERE seller_id = $1 AND channel_id = $2 FOR UPDATE`,
      [input.sellerId, channelId]
    );
    let connectionId: string;
    if (existing.rowCount && existing.rowCount > 0) {
      connectionId = existing.rows[0].id;
      await client.query(
        `UPDATE channel_connection
         SET credentials = $1, status = 'active', last_error = NULL, disconnected_at = NULL, updated_at = now()
         WHERE id = $2`,
        [JSON.stringify(input.credentials), connectionId]
      );
    } else {
      const inserted = await client.query(
        `INSERT INTO channel_connection (seller_id, channel_id, credentials, status)
         VALUES ($1,$2,$3,'active') RETURNING id`,
        [input.sellerId, channelId, JSON.stringify(input.credentials)]
      );
      connectionId = inserted.rows[0].id;
    }
    await client.query("COMMIT");
    return getConnectionSummary(db, input.sellerId, connectionId);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function getConnectionSummary(
  db: QueryExecutor,
  sellerId: string,
  connectionId: string
): Promise<ConnectionSummary> {
  const result = await db.query(
    `SELECT cc.id, ch.code, ch.display_name, cc.status, cc.last_synced_at, cc.last_error,
            cc.disconnected_at, cc.credentials
     FROM channel_connection cc
     JOIN channel ch ON ch.id = cc.channel_id
     WHERE cc.id = $1 AND cc.seller_id = $2`,
    [connectionId, sellerId]
  );
  if (result.rowCount === 0) throw new NotFoundError("connection_not_found");
  return toSummary(result.rows[0]);
}

function toSummary(row: {
  id: string;
  code: string;
  display_name: string;
  status: string;
  last_synced_at: Date | null;
  last_error: string | null;
  disconnected_at: Date | null;
  credentials: unknown;
}): ConnectionSummary {
  const setup = CHANNEL_SETUP[row.code];
  const creds = (row.credentials ?? {}) as Record<string, unknown>;
  return {
    id: row.id,
    code: row.code,
    displayName: row.display_name,
    status: row.status,
    lastSyncedAt: row.last_synced_at,
    lastError: row.last_error,
    disconnectedAt: row.disconnected_at,
    configured: (setup?.credentialFields ?? []).every((field) => typeof creds[field] === "string" && String(creds[field]).trim().length > 0)
  };
}

/**
 * Disconnects a channel without deleting historical orders/listings: all
 * listings under the connection are marked inactive, the connection is flagged
 * `disconnected`, and future sync runs skip it.
 */
export async function disconnectChannel(
  db: QueryExecutor,
  sellerId: string,
  connectionId: string
): Promise<ConnectionSummary> {
  const existing = await db.query(
    `SELECT id FROM channel_connection WHERE id = $1 AND seller_id = $2`,
    [connectionId, sellerId]
  );
  if (existing.rowCount === 0) throw new NotFoundError("connection_not_found");

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `UPDATE channel_listing SET is_active = false WHERE channel_connection_id = $1`,
      [connectionId]
    );
    await client.query(
      `UPDATE channel_connection
       SET status = 'disconnected', disconnected_at = now(), last_error = NULL, updated_at = now()
       WHERE id = $1`,
      [connectionId]
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  return getConnectionSummary(db, sellerId, connectionId);
}

export interface ImportListingsResult {
  connectionId: string;
  imported: number;
  updated: number;
  skipped: number;
  listings: Array<{
    id: string;
    externalProductId: string;
    externalVariantId: string | null;
    channelTitle: string;
    channelPrice: number | null;
    channelStock: number | null;
    matchStatus: string;
  }>;
}

/**
 * Imports a channel's product catalog into `channel_listing` (idempotent by
 * connection + external product/variant id). Existing matched listings keep
 * their SKU link; only catalog metadata is refreshed.
 */
export async function importChannelListings(
  db: QueryExecutor,
  sellerId: string,
  connectionId: string,
  resolveConnector: ConnectorResolver
): Promise<ImportListingsResult> {
  const connRes = await db.query(
    `SELECT cc.id, ch.code, cc.credentials, cc.disconnected_at
     FROM channel_connection cc
     JOIN channel ch ON ch.id = cc.channel_id
     WHERE cc.id = $1 AND cc.seller_id = $2`,
    [connectionId, sellerId]
  );
  if (connRes.rowCount === 0) throw new NotFoundError("connection_not_found");
  const conn = connRes.rows[0];
  if (conn.disconnected_at) throw new ConflictError("channel_disconnected");

  const connector: ChannelConnector = resolveConnector(conn.code, conn.credentials);
  let remote: NormalizedListing[];
  try {
    remote = await connector.fetchListings();
  } catch (err) {
    const message = err instanceof Error ? err.message : "listing_import_failed";
    await db.query(
      `UPDATE channel_connection SET status = 'error', last_error = $1, updated_at = now() WHERE id = $2`,
      [message, connectionId]
    );
    throw new HttpError(502, "listing_import_failed");
  }

  let imported = 0;
  let updated = 0;
  let skipped = 0;
  const listings: ImportListingsResult["listings"] = [];

  for (const item of remote) {
    if (!item.externalProductId) {
      skipped += 1;
      continue;
    }
    const variantId = item.externalVariantId ?? null;
    const existing = await db.query(
      `SELECT id FROM channel_listing
       WHERE channel_connection_id = $1 AND external_product_id = $2
         AND (external_variant_id = $3 OR ($3 IS NULL AND external_variant_id IS NULL))`,
      [connectionId, item.externalProductId, variantId]
    );
    let listingId: string;
    let matchStatus: string;
    if (existing.rowCount && existing.rowCount > 0) {
      listingId = existing.rows[0].id;
      const updatedRow = await db.query(
        `UPDATE channel_listing
         SET channel_title = $1, channel_price = $2, channel_stock = $3,
             is_active = $4, last_synced_at = now()
         WHERE id = $5
         RETURNING match_status`,
        [
          item.title,
          item.price ?? null,
          item.stock ?? null,
          (item.stock ?? 0) > 0,
          listingId
        ]
      );
      matchStatus = updatedRow.rows[0].match_status;
      updated += 1;
    } else {
      const inserted = await db.query(
        `INSERT INTO channel_listing
          (channel_connection_id, external_product_id, external_variant_id, channel_title,
           channel_price, channel_stock, is_active, match_status, last_synced_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'unmatched',now())
         RETURNING id, match_status`,
        [
          connectionId,
          item.externalProductId,
          variantId,
          item.title || item.externalProductId,
          item.price ?? null,
          item.stock ?? null,
          (item.stock ?? 0) > 0
        ]
      );
      listingId = inserted.rows[0].id;
      matchStatus = inserted.rows[0].match_status;
      imported += 1;
    }
    listings.push({
      id: listingId,
      externalProductId: item.externalProductId,
      externalVariantId: variantId,
      channelTitle: item.title,
      channelPrice: item.price ?? null,
      channelStock: item.stock ?? null,
      matchStatus
    });
  }

  await db.query(
    `UPDATE channel_connection SET status = 'active', last_error = NULL, last_synced_at = now(), updated_at = now()
     WHERE id = $1`,
    [connectionId]
  );

  return { connectionId, imported, updated, skipped, listings };
}

export interface ReconciliationItem {
  skuId: string;
  channelListingId: string;
  channelCode: string;
  externalProductId: string;
  expectedStock: number;
  channelStock: number | null;
  expectedActive: boolean;
  channelActive: boolean;
  action: "push_stock" | "activate_listing" | "deactivate_listing" | "none";
}

/**
 * Compares every active listing's channel state against Master stock and
 * either reports (`apply: false`) or pushes the corrective action
 * (`apply: true`). Pushing uses the same idempotent sync job path.
 */
export async function reconcileListings(
  db: QueryExecutor,
  sellerId: string,
  resolveConnector: ConnectorResolver,
  options: { apply?: boolean } = {}
): Promise<{ items: ReconciliationItem[]; pushed: SyncMetricsPushSummary }> {
  const result = await db.query(
    `SELECT cl.id AS channel_listing_id, cl.sku_id, cl.external_product_id,
            cl.channel_stock, cl.is_active, cc.id AS channel_connection_id,
            ch.code AS channel_code, i.quantity_on_hand
     FROM channel_listing cl
     JOIN channel_connection cc ON cc.id = cl.channel_connection_id
     JOIN channel ch ON ch.id = cc.channel_id
     JOIN inventory i ON i.sku_id = cl.sku_id
     WHERE cc.seller_id = $1 AND cc.disconnected_at IS NULL AND cl.sku_id IS NOT NULL
     ORDER BY cl.created_at`,
    [sellerId]
  );

  const items: ReconciliationItem[] = [];
  const skuIdsToPush = new Set<string>();
  for (const row of result.rows) {
    const expectedStock = Number(row.quantity_on_hand);
    const channelStock = row.channel_stock === null ? null : Number(row.channel_stock);
    const expectedActive = expectedStock > 0;
    const channelActive = Boolean(row.is_active);
    let action: ReconciliationItem["action"] = "none";
    if (channelStock !== expectedStock) action = "push_stock";
    else if (expectedActive && !channelActive) action = "activate_listing";
    else if (!expectedActive && channelActive) action = "deactivate_listing";
    if (action !== "none" && options.apply) skuIdsToPush.add(row.sku_id);
    items.push({
      skuId: row.sku_id,
      channelListingId: row.channel_listing_id,
      channelCode: row.channel_code,
      externalProductId: row.external_product_id,
      expectedStock,
      channelStock,
      expectedActive,
      channelActive,
      action
    });
  }

  let pushed: SyncMetricsPushSummary = { attempted: 0, succeeded: 0, failed: 0 };
  if (options.apply) {
    for (const skuId of skuIdsToPush) {
      const results = await syncInventoryToChannels(db, skuId, resolveConnector);
      for (const item of results) {
        pushed.attempted += 1;
        if (item.status === "success") pushed.succeeded += 1;
        else pushed.failed += 1;
      }
    }
  }
  return { items, pushed };
}

export interface SyncMetricsPushSummary {
  attempted: number;
  succeeded: number;
  failed: number;
}

export interface ImportOrdersResult {
  connectionId: string;
  pulled: number;
  created: number;
  duplicate: number;
  outOfStockSkuIds: string[];
  orders: Array<{ orderId: string; externalOrderId: string; created: boolean }>;
}

/**
 * Pulls recent orders from a polling-capable connector and runs them through
 * the same idempotent order pipeline as webhooks. Inbound orders decrement
 * master stock, and `adjustInventory` then pushes the new stock back to every
 * mapped channel (the second direction of sync).
 */
export async function importChannelOrders(
  db: QueryExecutor,
  sellerId: string,
  connectionId: string,
  resolveConnector: ConnectorResolver,
  sinceIso?: string
): Promise<ImportOrdersResult> {
  const connRes = await db.query(
    `SELECT cc.id, ch.code, cc.credentials, cc.disconnected_at
     FROM channel_connection cc
     JOIN channel ch ON ch.id = cc.channel_id
     WHERE cc.id = $1 AND cc.seller_id = $2`,
    [connectionId, sellerId]
  );
  if (connRes.rowCount === 0) throw new NotFoundError("connection_not_found");
  const conn = connRes.rows[0];
  if (conn.disconnected_at) throw new ConflictError("channel_disconnected");

  const connector = resolveConnector(conn.code, conn.credentials);
  let events: NormalizedOrderEvent[];
  try {
    events = await connector.fetchOrders(sinceIso);
  } catch (err) {
    const message = err instanceof Error ? err.message : "order_import_failed";
    await db.query(
      `UPDATE channel_connection SET status = 'error', last_error = $1, updated_at = now() WHERE id = $2`,
      [message, connectionId]
    );
    throw new HttpError(502, "order_import_failed");
  }

  const summary: ImportOrdersResult = {
    connectionId,
    pulled: events.length,
    created: 0,
    duplicate: 0,
    outOfStockSkuIds: [],
    orders: []
  };

  for (const event of events) {
    const items: Array<{ skuId: string; quantity: number; unitPrice: number }> = [];
    for (const item of event.items) {
      const [externalProductId, externalVariantId] = item.externalSkuRef.split(":");
      const listing = await db.query(
        `SELECT sku_id FROM channel_listing
         WHERE channel_connection_id = $1 AND external_product_id = $2
           AND (external_variant_id = $3 OR ($3 IS NULL AND external_variant_id IS NULL))
           AND sku_id IS NOT NULL`,
        [connectionId, externalProductId, externalVariantId ?? null]
      );
      if (listing.rowCount === 0) continue;
      items.push({ skuId: listing.rows[0].sku_id, quantity: item.quantity, unitPrice: item.unitPrice });
    }
    const created = await createOrder(db, {
      sellerId,
      channelConnectionId: connectionId,
      externalOrderId: event.externalOrderId,
      status: event.status,
      statusSource: "channel_import",
      customerName: event.customerName,
      customerPhone: event.customerPhone,
      totalAmount: event.totalAmount,
      placedAt: event.placedAt,
      items,
      inventorySync: (skuId) => syncInventoryToChannels(db, skuId, resolveConnector)
    });
    if (created.created) summary.created += 1;
    else summary.duplicate += 1;
    for (const skuId of created.outOfStockSkuIds) {
      if (!summary.outOfStockSkuIds.includes(skuId)) summary.outOfStockSkuIds.push(skuId);
    }
    summary.orders.push({
      orderId: created.orderId,
      externalOrderId: event.externalOrderId,
      created: created.created
    });
  }

  await db.query(
    `UPDATE channel_connection SET status = 'active', last_error = NULL, last_synced_at = now(), updated_at = now()
     WHERE id = $1`,
    [connectionId]
  );
  return summary;
}

