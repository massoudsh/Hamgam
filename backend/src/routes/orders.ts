import { Router } from "express";
import { z } from "zod";
import type { QueryExecutor } from "../db/pool.js";
import {
  listOrderHub,
  listOrderStatusHistory,
  listReturnableOrderItems,
  updateOrderStatus
} from "../domain/orders.js";
import { HttpError } from "../errors.js";
import { sellerQuerySchema } from "./schemas.js";
import { syncInventoryToChannels, type ConnectorResolver } from "../domain/listingSync.js";
import { createConnectorForChannel } from "../connectors/factory.js";

const statusSchema = z.object({
  sellerId: z.string().uuid(),
  status: z.enum(["processing", "shipped", "delivered", "cancelled"]),
  trackingCode: z.string().max(120).optional(),
  note: z.string().max(500).optional()
});

const dateBoundSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}(T.*)?$/, "invalid_date");

const filterSchema = z.object({
  sellerId: z.string().uuid(),
  channel: z.string().optional(),
  status: z.string().optional(),
  from: dateBoundSchema.optional(),
  to: dateBoundSchema.optional(),
  limit: z.coerce.number().int().positive().max(200).optional(),
  offset: z.coerce.number().int().min(0).optional()
});

/**
 * Date-only filter values (`YYYY-MM-DD`) describe a whole calendar day: `from`
 * starts at 00:00 and `to` runs through 23:59:59.999 UTC so orders placed later
 * on the chosen day are included. Full ISO timestamps are kept as given.
 */
export function parseDateBound(value: string | undefined, endOfDay: boolean): Date | undefined {
  if (!value) return undefined;
  const candidate = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? `${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`
    : value;
  const parsed = new Date(candidate);
  if (Number.isNaN(parsed.getTime())) throw new HttpError(400, "invalid_date");
  return parsed;
}

export function ordersRouter(
  db: QueryExecutor,
  resolveConnector: ConnectorResolver = createConnectorForChannel
): Router {
  const router = Router();

  router.get("/orders", async (req, res, next) => {
    try {
      const parsed = filterSchema.parse(req.query);
      const rows = await listOrderHub(db, {
        sellerId: parsed.sellerId,
        channelCode: parsed.channel,
        status: parsed.status,
        from: parseDateBound(parsed.from, false),
        to: parseDateBound(parsed.to, true),
        limit: parsed.limit,
        offset: parsed.offset
      });
      res.json({ items: rows });
    } catch (err) {
      next(err);
    }
  });

  router.get("/orders/:orderId/returnable-items", async (req, res, next) => {
    try {
      const { sellerId } = sellerQuerySchema.parse(req.query);
      const { orderId } = z.object({ orderId: z.string().uuid() }).parse(req.params);
      res.json({ items: await listReturnableOrderItems(db, sellerId, orderId) });
    } catch (err) {
      next(err);
    }
  });

  router.patch("/orders/:orderId/status", async (req, res, next) => {
    try {
      const parsed = statusSchema.parse(req.body);
      const { orderId } = z.object({ orderId: z.string().uuid() }).parse(req.params);
      const updated = await updateOrderStatus(db, {
        sellerId: parsed.sellerId,
        orderId,
        status: parsed.status,
        trackingCode: parsed.trackingCode,
        note: parsed.note
      }, {
        sync: (skuId) => syncInventoryToChannels(db, skuId, resolveConnector)
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.get("/orders/:orderId/history", async (req, res, next) => {
    try {
      const { sellerId } = sellerQuerySchema.parse(req.query);
      const { orderId } = z.object({ orderId: z.string().uuid() }).parse(req.params);
      res.json({ items: await listOrderStatusHistory(db, sellerId, orderId) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
