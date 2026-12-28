import { Router } from "express";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import type { QueryExecutor } from "../db/pool.js";
import { adjustInventory, getInventory, listCriticalStock } from "../domain/inventory.js";
import { syncInventoryToChannels, type ConnectorResolver } from "../domain/listingSync.js";
import { createConnectorForChannel } from "../connectors/factory.js";
import { sellerQuerySchema } from "./schemas.js";

const adjustSchema = z.object({
  sellerId: z.string().uuid(),
  changeQty: z.number().int().refine((value) => value !== 0, "change_qty_non_zero"),
  reason: z.enum(["manual_adjustment", "reconciliation", "purchase_receipt"]).default("manual_adjustment"),
  eventId: z.string().trim().min(1).max(100).optional(),
  referenceId: z.string().uuid().optional()
});

export function inventoryRouter(
  db: QueryExecutor,
  resolveConnector: ConnectorResolver = createConnectorForChannel
): Router {
  const router = Router();

  router.get("/inventory/critical", async (req, res, next) => {
    try {
      const { sellerId } = sellerQuerySchema.parse(req.query);
      const rows = await listCriticalStock(db, sellerId);
      res.json({ items: rows });
    } catch (err) {
      next(err);
    }
  });

  router.get("/inventory/:skuId", async (req, res, next) => {
    try {
      const snapshot = await getInventory(db, req.params.skuId);
      if (!snapshot) {
        res.status(404).json({ error: "sku_not_found" });
        return;
      }
      res.json(snapshot);
    } catch (err) {
      next(err);
    }
  });

  router.post("/inventory/:skuId/adjust", async (req, res, next) => {
    try {
      const { skuId } = z.object({ skuId: z.string().uuid() }).parse(req.params);
      const parsed = adjustSchema.parse(req.body);
      const owned = await db.query(`SELECT 1 FROM sku WHERE id = $1 AND seller_id = $2`, [skuId, parsed.sellerId]);
      if (!owned.rowCount) {
        res.status(404).json({ error: "sku_not_found" });
        return;
      }
      const snapshot = await adjustInventory(
        db,
        {
          skuId,
          changeQty: parsed.changeQty,
          reason: parsed.reason,
          eventId: `manual:${parsed.sellerId}:${parsed.eventId ?? randomUUID()}`,
          referenceId: parsed.referenceId
        },
        { sync: (changedSkuId) => syncInventoryToChannels(db, changedSkuId, resolveConnector) }
      );
      res.json(snapshot);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
