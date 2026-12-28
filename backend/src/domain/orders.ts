import type { QueryExecutor } from "../db/pool.js";
import { adjustInventory, InsufficientStockError, type InventorySyncHandler } from "./inventory.js";
import { ConflictError, NotFoundError } from "../errors.js";

export interface NormalizedOrderItem {
  skuId: string;
  quantity: number;
  unitPrice: number;
}

export interface CreateOrderInput {
  sellerId: string;
  channelConnectionId: string;
  externalOrderId: string;
  status?: string;
  statusSource?: string;
  customerName?: string;
  customerPhone?: string;
  totalAmount?: number;
  placedAt: Date;
  items: NormalizedOrderItem[];
  /** Optional injected sync handler so routes/tests reuse the configured connector resolver. */
  inventorySync?: InventorySyncHandler;
}

export interface CreateOrderResult {
  orderId: string;
  created: boolean; // false if this order already existed (idempotent replay)
  outOfStockSkuIds: string[];
}

export interface OrderStatusHistoryRow {
  id: number;
  orderId: string;
  fromStatus: string | null;
  toStatus: string;
  source: string;
  note: string | null;
  createdAt: Date;
}

async function recordOrderStatusHistory(
  db: Pick<QueryExecutor, "query">,
  input: {
    orderId: string;
    sellerId: string;
    fromStatus: string | null;
    toStatus: string;
    source: string;
    note?: string | null;
  }
): Promise<void> {
  await db.query(
    `INSERT INTO order_status_history (order_id, seller_id, from_status, to_status, source, note)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [input.orderId, input.sellerId, input.fromStatus, input.toStatus, input.source, input.note ?? null]
  );
}

/**
 * Creates an order and decrements inventory for each line item.
 * Idempotent on (channel_connection_id, external_order_id): a duplicate
 * webhook/poll for the same channel order is a no-op that returns the
 * existing order id instead of creating a duplicate or double-decrementing stock.
 */
export async function createOrder(
  db: QueryExecutor,
  input: CreateOrderInput
): Promise<CreateOrderResult> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");

    // Fast path for replayed webhooks/polls. The ON CONFLICT guard below
    // covers the true concurrent race on real PostgreSQL.
    const existingBeforeInsert = await client.query(
      `SELECT id, status FROM "order" WHERE channel_connection_id = $1 AND external_order_id = $2`,
      [input.channelConnectionId, input.externalOrderId]
    );
    if (existingBeforeInsert.rowCount && existingBeforeInsert.rowCount > 0) {
      await client.query("COMMIT");
      const orderId = existingBeforeInsert.rows[0].id as string;
      const outOfStockSkuIds =
        existingBeforeInsert.rows[0].status === "cancelled" || existingBeforeInsert.rows[0].status === "returned"
          ? []
          : await applyOrderInventoryEffects(db, orderId, input.inventorySync);
      return { orderId, created: false, outOfStockSkuIds };
    }

    const inserted = await client.query(
      `INSERT INTO "order"
        (seller_id, channel_connection_id, external_order_id, status, customer_name, customer_phone, total_amount, placed_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (channel_connection_id, external_order_id) DO NOTHING
       RETURNING id`,
      [
        input.sellerId,
        input.channelConnectionId,
        input.externalOrderId,
        input.status ?? "new",
        input.customerName ?? null,
        input.customerPhone ?? null,
        input.totalAmount ?? null,
        input.placedAt
      ]
    );
    if (!inserted.rowCount || inserted.rowCount === 0) {
      const existing = await client.query(
        `SELECT id, status FROM "order" WHERE channel_connection_id = $1 AND external_order_id = $2`,
        [input.channelConnectionId, input.externalOrderId]
      );
      await client.query("COMMIT");
      const orderId = existing.rows[0].id as string;
      const outOfStockSkuIds =
        existing.rows[0].status === "cancelled" || existing.rows[0].status === "returned"
          ? []
          : await applyOrderInventoryEffects(db, orderId, input.inventorySync);
      return { orderId, created: false, outOfStockSkuIds };
    }
    const orderId = inserted.rows[0].id as string;

    await recordOrderStatusHistory(client, {
      orderId,
      sellerId: input.sellerId,
      fromStatus: null,
      toStatus: input.status ?? "new",
      source: input.statusSource ?? "channel_import"
    });

    for (const item of input.items) {
      await client.query(
        `INSERT INTO order_item (order_id, sku_id, quantity, unit_price) VALUES ($1,$2,$3,$4)`,
        [orderId, item.skuId, item.quantity, item.unitPrice]
      );
    }

    await client.query("COMMIT");

    const outOfStockSkuIds = await applyOrderInventoryEffects(db, orderId, input.inventorySync);

    return { orderId, created: true, outOfStockSkuIds };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Applies the order's stock deduction from persisted order items. Because each
 * deduction uses `order:<id>:<sku>` as its idempotency key, replaying this for
 * an existing order heals a previous partial failure without double-saving.
 */
async function applyOrderInventoryEffects(
  db: QueryExecutor,
  orderId: string,
  sync?: InventorySyncHandler
): Promise<string[]> {
  const itemsRes = await db.query(
    `SELECT sku_id, quantity FROM order_item WHERE order_id = $1 ORDER BY id`,
    [orderId]
  );
  const outOfStockSkuIds: string[] = [];
  for (const item of itemsRes.rows) {
    try {
      const snapshot = await adjustInventory(
        db,
        {
          skuId: item.sku_id,
          changeQty: -Number(item.quantity),
          reason: "order",
          eventId: `order:${orderId}:${item.sku_id}`,
          referenceId: orderId
        },
        sync ? { sync } : {}
      );
      if (snapshot.isOutOfStock && !outOfStockSkuIds.includes(item.sku_id)) outOfStockSkuIds.push(item.sku_id);
    } catch (err) {
      if (err instanceof InsufficientStockError) {
        // Order is still recorded (source of truth for what was sold); the
        // stock discrepancy is surfaced to the seller instead of silently dropped.
        if (!outOfStockSkuIds.includes(item.sku_id)) outOfStockSkuIds.push(item.sku_id);
        continue;
      }
      throw err;
    }
  }
  return outOfStockSkuIds;
}

export interface OrderHubFilters {
  sellerId: string;
  channelCode?: string;
  status?: string;
  from?: Date;
  to?: Date;
  limit?: number;
  offset?: number;
}

export interface OrderHubRow {
  id: string;
  externalOrderId: string;
  status: string;
  channelCode: string;
  channelDisplayName: string;
  customerName: string | null;
  totalAmount: number | null;
  placedAt: Date;
  trackingCode: string | null;
  shippedAt: Date | null;
  deliveredAt: Date | null;
}

export interface ReturnableOrderItem {
  id: string;
  skuId: string;
  canonicalTitle: string;
  quantity: number;
}

export async function listReturnableOrderItems(
  db: QueryExecutor,
  sellerId: string,
  orderId: string
): Promise<ReturnableOrderItem[]> {
  const result = await db.query(
    `SELECT oi.id, oi.sku_id, s.canonical_title, oi.quantity
     FROM order_item oi
     JOIN "order" o ON o.id = oi.order_id
     JOIN sku s ON s.id = oi.sku_id
     WHERE oi.order_id = $1 AND o.seller_id = $2 AND o.status = 'shipped'
     ORDER BY oi.id`,
    [orderId, sellerId]
  );
  return result.rows.map((row) => ({
    id: row.id,
    skuId: row.sku_id,
    canonicalTitle: row.canonical_title,
    quantity: Number(row.quantity)
  }));
}
export async function listOrderHub(db: QueryExecutor, filters: OrderHubFilters): Promise<OrderHubRow[]> {
  const conditions: string[] = [`o.seller_id = $1`];
  const params: unknown[] = [filters.sellerId];

  if (filters.channelCode) {
    params.push(filters.channelCode);
    conditions.push(`c.code = $${params.length}`);
  }
  if (filters.status) {
    params.push(filters.status);
    conditions.push(`o.status = $${params.length}`);
  }
  if (filters.from) {
    params.push(filters.from);
    conditions.push(`o.placed_at >= $${params.length}`);
  }
  if (filters.to) {
    params.push(filters.to);
    conditions.push(`o.placed_at <= $${params.length}`);
  }

  const limit = filters.limit ?? 50;
  const offset = filters.offset ?? 0;
  params.push(limit);
  params.push(offset);

  const result = await db.query(
    `SELECT o.id, o.external_order_id, o.status, c.code AS channel_code, c.display_name AS channel_display_name,
            o.customer_name, o.total_amount, o.placed_at,
            o.tracking_code, o.shipped_at, o.delivered_at
     FROM "order" o
     JOIN channel_connection cc ON cc.id = o.channel_connection_id
     JOIN channel c ON c.id = cc.channel_id
     WHERE ${conditions.join(" AND ")}
     ORDER BY o.placed_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return result.rows.map((row) => ({
    id: row.id,
    externalOrderId: row.external_order_id,
    status: row.status,
    channelCode: row.channel_code,
    channelDisplayName: row.channel_display_name,
    customerName: row.customer_name,
    totalAmount: row.total_amount === null ? null : Number(row.total_amount),
    placedAt: row.placed_at,
    trackingCode: row.tracking_code ?? null,
    shippedAt: row.shipped_at ?? null,
    deliveredAt: row.delivered_at ?? null
  }));
}

export type FulfillmentStatus = "processing" | "shipped" | "delivered" | "cancelled";

/** Allowed order transitions. Returns are handled by the returns engine, not here. */
const TRANSITIONS: Record<string, FulfillmentStatus[]> = {
  new: ["processing", "cancelled"],
  processing: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
  returned: []
};

export interface UpdateOrderStatusInput {
  sellerId: string;
  orderId: string;
  status: FulfillmentStatus;
  trackingCode?: string;
  note?: string;
}

export interface UpdatedOrder {
  id: string;
  status: string;
  trackingCode: string | null;
  shippedAt: Date | null;
  deliveredAt: Date | null;
}

/**
 * Fulfillment workflow: moves an order through new → processing → shipped →
 * delivered (or cancels it before shipping). Shipping records the tracking code
 * and timestamp; cancelling restocks only the units that were actually deducted
 * at order creation (read back from the ledger, so orders that were recorded
 * without enough stock never get phantom stock added).
 */
export async function updateOrderStatus(
  db: QueryExecutor,
  input: UpdateOrderStatusInput,
  options: { sync?: InventorySyncHandler } = {}
): Promise<UpdatedOrder> {
  const trackingCode = input.trackingCode?.trim() || null;
  const client = await db.connect();
  let row: { id: string; status: string; tracking_code: string | null; shipped_at: Date | null; delivered_at: Date | null };
  let fromStatus = "";
  try {
    await client.query("BEGIN");
    const current = await client.query(
      `SELECT id, status FROM "order" WHERE id = $1 AND seller_id = $2 FOR UPDATE`,
      [input.orderId, input.sellerId]
    );
    if (current.rowCount === 0) throw new NotFoundError("order_not_found");
    fromStatus = current.rows[0].status as string;
    const allowed = TRANSITIONS[fromStatus] ?? [];
    if (!allowed.includes(input.status)) {
      throw new ConflictError(`invalid_transition_${fromStatus}_to_${input.status}`);
    }

    const updated = await client.query(
      `UPDATE "order"
       SET status = $1,
           tracking_code = COALESCE($2, tracking_code),
           shipped_at = CASE WHEN $1 = 'shipped' THEN now() ELSE shipped_at END,
           delivered_at = CASE WHEN $1 = 'delivered' THEN now() ELSE delivered_at END,
           updated_at = now()
       WHERE id = $3
       RETURNING id, status, tracking_code, shipped_at, delivered_at`,
      [input.status, trackingCode, input.orderId]
    );
    row = updated.rows[0];
    await recordOrderStatusHistory(client, {
      orderId: input.orderId,
      sellerId: input.sellerId,
      fromStatus,
      toStatus: input.status,
      source: "manual",
      note: input.note
    });
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  if (input.status === "cancelled") {
    const deducted = await db.query(
      `SELECT sku_id, SUM(change_qty) AS net_change
       FROM inventory_ledger
       WHERE reference_id = $1 AND reason = 'order'
       GROUP BY sku_id`,
      [input.orderId]
    );
    for (const row of deducted.rows) {
      const quantity = -Number(row.net_change);
      if (quantity <= 0) continue;
      await adjustInventory(db, {
        skuId: row.sku_id,
        changeQty: quantity,
        reason: "cancellation",
        eventId: `cancel:${input.orderId}:${row.sku_id}`,
        referenceId: input.orderId
      }, options.sync ? { sync: options.sync } : {});
    }
  }

  return {
    id: row.id,
    status: row.status,
    trackingCode: row.tracking_code,
    shippedAt: row.shipped_at,
    deliveredAt: row.delivered_at
  };
}

export async function listOrderStatusHistory(
  db: QueryExecutor,
  sellerId: string,
  orderId: string
): Promise<OrderStatusHistoryRow[]> {
  const owned = await db.query(`SELECT 1 FROM "order" WHERE id = $1 AND seller_id = $2`, [orderId, sellerId]);
  if (owned.rowCount === 0) throw new NotFoundError("order_not_found");
  const result = await db.query(
    `SELECT id, order_id, from_status, to_status, source, note, created_at
     FROM order_status_history
     WHERE order_id = $1 AND seller_id = $2
     ORDER BY created_at ASC, id ASC`,
    [orderId, sellerId]
  );
  return result.rows.map((row) => ({
    id: Number(row.id),
    orderId: row.order_id,
    fromStatus: row.from_status,
    toStatus: row.to_status,
    source: row.source,
    note: row.note,
    createdAt: row.created_at
  }));
}
