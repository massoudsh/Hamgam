import { Router } from "express";
import type { QueryExecutor } from "../db/pool.js";
import { getDashboardKpis, getSalesReport } from "../domain/dashboard.js";
import { sellerQuerySchema } from "./schemas.js";

export function dashboardRouter(db: QueryExecutor): Router {
  const router = Router();

  router.get("/dashboard/kpis", async (req, res, next) => {
    try {
      const { sellerId } = sellerQuerySchema.parse(req.query);
      const kpis = await getDashboardKpis(db, sellerId);
      res.json(kpis);
    } catch (err) {
      next(err);
    }
  });

  router.get("/dashboard/reports/sales", async (req, res, next) => {
    try {
      const { sellerId } = sellerQuerySchema.parse(req.query);
      res.json(await getSalesReport(db, sellerId));
    } catch (err) {
      next(err);
    }
  });
  return router;
}
