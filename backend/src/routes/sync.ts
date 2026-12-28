import { Router } from "express";
import { z } from "zod";
import type { QueryExecutor } from "../db/pool.js";
import {
  syncInventoryToChannels,
  listSyncJobs,
  listConnectionErrors,
  retrySyncJob,
  getSyncJob,
  getSyncMetrics
} from "../domain/listingSync.js";
import { reconcileListings } from "../domain/channelLifecycle.js";
import { createConnectorForChannel } from "../connectors/factory.js";
import { sellerQuerySchema } from "./schemas.js";
import type { ConnectorResolver } from "../domain/listingSync.js";

const syncInventorySchema = z.object({
  sellerId: z.string().uuid().optional(),
  idempotencyKey: z.string().min(1).max(200).optional()
});

export function syncRouter(db: QueryExecutor, resolveConnector: ConnectorResolver = createConnectorForChannel): Router {
  const router = Router();

  // Pushes current stock for a SKU to all its matched channel listings; auto-disables at zero stock.
  router.post("/sync/inventory/:skuId", async (req, res, next) => {
    try {
      const { skuId } = z.object({ skuId: z.string().uuid() }).parse(req.params);
      const { sellerId, idempotencyKey } = syncInventorySchema.parse(req.body ?? {});
      if (sellerId) {
        const owned = await db.query(
          `SELECT 1 FROM sku WHERE id = $1 AND seller_id = $2`,
          [skuId, sellerId]
        );
        if (owned.rowCount === 0) {
          res.status(404).json({ error: "sku_not_found" });
          return;
        }
      }
      const results = await syncInventoryToChannels(db, skuId, resolveConnector, { idempotencyKey });
      res.json({ results });
    } catch (err) {
      next(err);
    }
  });

  router.get("/sync/jobs", async (req, res, next) => {
    try {
      const { sellerId, status } = sellerQuerySchema.extend({ status: z.string().optional() }).parse(req.query);
      const jobs = await listSyncJobs(db, sellerId, { status });
      res.json({ jobs });
    } catch (err) {
      next(err);
    }
  });

  // Powers the "connection error resolution" page.
  router.get("/sync/connection-errors", async (req, res, next) => {
    try {
      const { sellerId } = sellerQuerySchema.parse(req.query);
      const errors = await listConnectionErrors(db, sellerId);
      res.json({ errors });
    } catch (err) {
      next(err);
    }
  });

  router.get("/sync/metrics", async (req, res, next) => {
    try {
      const { sellerId } = sellerQuerySchema.parse(req.query);
      res.json(await getSyncMetrics(db, sellerId));
    } catch (err) {
      next(err);
    }
  });

  router.get("/sync/jobs/:jobId", async (req, res, next) => {
    try {
      const { jobId } = z.object({ jobId: z.coerce.number().int().positive() }).parse(req.params);
      const { sellerId } = sellerQuerySchema.parse(req.query);
      res.json(await getSyncJob(db, sellerId, jobId));
    } catch (err) {
      next(err);
    }
  });

  // Replays a failed job against the listing's current stock; a successful job is a no-op.
  router.post("/sync/jobs/:jobId/retry", async (req, res, next) => {
    try {
      const { jobId } = z.object({ jobId: z.coerce.number().int().positive() }).parse(req.params);
      const { sellerId } = sellerQuerySchema.parse(req.query);
      const result = await retrySyncJob(db, sellerId, jobId, resolveConnector);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post("/sync/reconcile", async (req, res, next) => {
    try {
      const parsed = z.object({ sellerId: z.string().uuid(), apply: z.boolean().optional() }).parse(req.body);
      res.json(await reconcileListings(db, parsed.sellerId, resolveConnector, { apply: parsed.apply ?? false }));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
