import type { QueryExecutor } from "../db/pool.js";
import { adjustInventory, type InventorySyncHandler } from "./inventory.js";
import { ConflictError, NotFoundError } from "../errors.js";

export interface CreateReturnInput {
  sellerId: string;
  orderId: string;
  reason?: string;
  /** Optional idempotency key: retrying the same return does not double-restock. */
  idempotencyKey?: string;
  items: Array<{
    orderItemId: string;
    quantity: number;
    restock?: boolean;
    disposition?: "restock" | "damaged" | "write_off";
  }>;
}

export interface ReturnRow {
  id: string;
  orderId: string;
  status: string;
  reason: string | null;
  createdAt: Date;
  items: Array<{
    orderItemId: string;
    skuId: string;
    quantity: number;
    restock: boolean;
    disposition?: "restock" | "damaged" | "write_off";
  }>;
}

export async function createReturn(
  db: QueryExecutor,
  input: CreateReturnInput,
  options: { sync?: InventorySyncHandler } = {}
): Promise<ReturnRow> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    // Locking the order serializes concurrent returns for the same order, so
    // idempotency-key lookups and returned-quantity checks cannot race.
    const lockedOrder = await client.query(
      `SELECT id, status FROM "order" WHERE id = $1 AND seller_id = $2 FOR UPDATE`,
      [input.orderId, input.sellerId]
    );
    if (lockedOrder.rowCount === 0) throw new NotFoundError("order_not_found");

    if (input.idempotencyKey) {
      const existing = await client.query(
        `SELECT rr.id FROM return_request rr
         JOIN "order" o ON o.id = rr.order_id
         WHERE rr.order_id = $1 AND rr.idempotency_key = $2 AND o.seller_id = $3`,
        [input.orderId, input.idempotencyKey, input.sellerId]
      );
      if (existing.rowCount && existing.rowCount > 0) {
        const existingId = existing.rows[0].id as string;
        await client.query("COMMIT");
        const found = (await listReturns(db, input.sellerId)).find((entry) => entry.id === existingId);
        if (!found) throw new Error("return_not_found");
        // Heal a previous partial failure: restocks are idempotent through
        // adjustInventory's eventId, so replaying the request applies only
        // units that were not already returned to stock.
        await applyReturnRestocks(db, found.id, found.items, options.sync);
        return found;
      }
    }
    if (lockedOrder.rows[0].status !== "shipped") throw new ConflictError("order_not_shipped");

    const orderItemById = new Map<string, { id: string; sku_id: string; quantity: number | string }>();
    for (const item of input.items) {
      const orderItem = await client.query(
        `SELECT oi.id, oi.sku_id, oi.quantity,
                COALESCE(SUM(CASE WHEN rr.order_id = oi.order_id THEN ri.quantity ELSE 0 END), 0) AS returned_quantity
         FROM order_item oi
         LEFT JOIN return_item ri ON ri.order_item_id = oi.id
         LEFT JOIN return_request rr ON rr.id = ri.return_request_id
         WHERE oi.order_id = $1 AND oi.id = $2
         GROUP BY oi.id, oi.sku_id, oi.quantity`,
        [input.orderId, item.orderItemId]
      );
      if (orderItem.rowCount === 0) throw new NotFoundError("return_item_not_found");
      const row = orderItem.rows[0];
      orderItemById.set(row.id, row);
      if (item.quantity + Number(row.returned_quantity) > Number(row.quantity)) {
        throw new ConflictError("return_quantity_exceeds_ordered");
      }
    }

    const created = await client.query(
      `INSERT INTO return_request (order_id, status, reason, idempotency_key)
       VALUES ($1, 'received', $2, $3)
       RETURNING id, status, reason, created_at`,
      [input.orderId, input.reason ?? null, input.idempotencyKey ?? null]
    );
    const returnId = created.rows[0].id as string;
    const items: ReturnRow["items"] = [];

    for (const item of input.items) {
      const orderItem = orderItemById.get(item.orderItemId)!;
      const disposition = item.disposition ?? (item.restock === false ? "damaged" : "restock");
      const restock = disposition === "restock";
      await client.query(
        `INSERT INTO return_item (return_request_id, order_item_id, quantity, restock, disposition)
         VALUES ($1, $2, $3, $4, $5)`,
        [returnId, item.orderItemId, item.quantity, restock, disposition]
      );
      const itemRow: ReturnRow["items"][number] = {
        orderItemId: item.orderItemId,
        skuId: orderItem.sku_id,
        quantity: item.quantity,
        restock
      };
      if (disposition !== "restock") itemRow.disposition = disposition;
      items.push(itemRow);
    }

    const currentOrder = await client.query(`SELECT status FROM "order" WHERE id = $1`, [input.orderId]);
    const previousStatus = currentOrder.rows[0]?.status ?? null;
    await client.query(`UPDATE "order" SET status = 'returned', updated_at = now() WHERE id = $1`, [input.orderId]);
    await client.query(
      `INSERT INTO order_status_history (order_id, seller_id, from_status, to_status, source, note)
       VALUES ($1,$2,$3,'returned','return', $4)`,
      [input.orderId, input.sellerId, previousStatus, input.reason ?? null]
    );
    await client.query("COMMIT");

    await applyReturnRestocks(db, returnId, items, options.sync);

    return {
      id: returnId,
      orderId: input.orderId,
      status: created.rows[0].status,
      reason: created.rows[0].reason,
      createdAt: created.rows[0].created_at,
      items
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function applyReturnRestocks(
  db: QueryExecutor,
  returnId: string,
  items: ReturnRow["items"],
  sync?: InventorySyncHandler
): Promise<void> {
  for (const item of items) {
    if (!item.restock) continue;
    await adjustInventory(db, {
      skuId: item.skuId,
      changeQty: item.quantity,
      reason: "return",
      eventId: `return:${returnId}:${item.orderItemId}`,
      referenceId: returnId
    }, sync ? { sync } : {});
  }
}

export async function listReturns(db: QueryExecutor, sellerId: string): Promise<ReturnRow[]> {
    const result = await db.query(
      `SELECT rr.id, rr.order_id, rr.status, rr.reason, rr.created_at,
            ri.order_item_id, oi.sku_id, ri.quantity, ri.restock, ri.disposition
     FROM return_request rr
     JOIN "order" o ON o.id = rr.order_id
     JOIN return_item ri ON ri.return_request_id = rr.id
     JOIN order_item oi ON oi.id = ri.order_item_id
     WHERE o.seller_id = $1
     ORDER BY rr.created_at DESC, ri.id ASC`,
    [sellerId]
  );
  const returns = new Map<string, ReturnRow>();
  for (const row of result.rows) {
    let returned = returns.get(row.id);
    if (!returned) {
      returned = {
        id: row.id,
        orderId: row.order_id,
        status: row.status,
        reason: row.reason,
        createdAt: row.created_at,
        items: []
      };
      returns.set(row.id, returned);
    }
    const itemRow: ReturnRow["items"][number] = {
      orderItemId: row.order_item_id,
      skuId: row.sku_id,
      quantity: Number(row.quantity),
      restock: row.restock
    };
    const disposition = (row.disposition ?? (row.restock ? "restock" : "damaged")) as NonNullable<
      ReturnRow["items"][number]["disposition"]
    >;
    if (disposition !== "restock") itemRow.disposition = disposition;
    returned.items.push(itemRow);
  }
  return [...returns.values()];
}
