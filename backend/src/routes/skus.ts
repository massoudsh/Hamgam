import { Router } from "express";
import { z } from "zod";
import type { QueryExecutor } from "../db/pool.js";
import { createSku, listSkus } from "../domain/sku.js";
import { ConflictError } from "../errors.js";
import { sellerQuerySchema } from "./schemas.js";

const createSkuSchema = z.object({
  sellerId: z.string().uuid(),
  internalCode: z.string().trim().min(1).max(80),
  canonicalTitle: z.string().trim().min(1).max(300),
  initialStock: z.number().int().min(0).max(1_000_000).optional(),
  lowStockThreshold: z.number().int().min(0).max(1_000_000).optional()
});

export function skusRouter(db: QueryExecutor): Router {
  const router = Router();

  router.get("/skus", async (req, res, next) => {
    try {
      const { sellerId } = sellerQuerySchema.parse(req.query);
      res.json({ items: await listSkus(db, sellerId) });
    } catch (err) {
      next(err);
    }
  });

  router.post("/skus", async (req, res, next) => {
    try {
      const parsed = createSkuSchema.parse(req.body);
      const existing = await db.query(
        `SELECT 1 FROM sku WHERE seller_id = $1 AND internal_code = $2`,
        [parsed.sellerId, parsed.internalCode]
      );
      if (existing.rowCount && existing.rowCount > 0) throw new ConflictError("sku_code_exists");
      const id = await createSku(db, parsed);
      const items = await listSkus(db, parsed.sellerId);
      res.status(201).json(items.find((item) => item.id === id));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
