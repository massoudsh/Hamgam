import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { ZodError } from "zod";
import type { QueryExecutor } from "./db/pool.js";
import { healthRouter } from "./routes/health.js";
import { inventoryRouter } from "./routes/inventory.js";
import { ordersRouter } from "./routes/orders.js";
import { dashboardRouter } from "./routes/dashboard.js";
import { connectorsRouter } from "./routes/connectors.js";
import { matchingRouter } from "./routes/matching.js";
import { syncRouter } from "./routes/sync.js";
import { returnsRouter } from "./routes/returns.js";
import { purchasingRouter } from "./routes/purchasing.js";
import { insightsRouter } from "./routes/insights.js";
import { createCorsMiddleware } from "./middleware/cors.js";
import { observabilityMiddleware } from "./middleware/observability.js";
import { HttpError } from "./errors.js";
import type { ConnectorResolver } from "./domain/listingSync.js";
import { skusRouter } from "./routes/skus.js";

export interface AppOptions {
  resolveConnector?: ConnectorResolver;
}

export function createApp(db: QueryExecutor, options: AppOptions = {}): Express {
  const app = express();
  const allowedOrigins = process.env.CORS_ORIGIN ?? "http://localhost:3000";
  app.use(createCorsMiddleware(allowedOrigins));
  app.use(observabilityMiddleware());
  app.use(express.json());

  app.use(healthRouter());
  app.use("/api", inventoryRouter(db, options.resolveConnector));
  app.use("/api", skusRouter(db));
  app.use("/api", ordersRouter(db, options.resolveConnector));
  app.use("/api", dashboardRouter(db));
  app.use("/api", connectorsRouter(db, options.resolveConnector));
  app.use("/api", matchingRouter(db));
  app.use("/api", syncRouter(db, options.resolveConnector));
  app.use("/api", returnsRouter(db, options.resolveConnector));
  app.use("/api", purchasingRouter(db));
  app.use("/api", insightsRouter(db));

  // Central error handler — keeps internals out of client-facing errors.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    if (err instanceof ZodError) {
      res.status(400).json({
        error: "validation_error",
        issues: err.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }))
      });
      return;
    }
    const message = err instanceof Error ? err.message : "";
    if (message.includes("Insufficient")) {
      res.status(409).json({ error: message });
      return;
    }
    if (message.includes("no_rows")) {
      res.status(404).json({ error: message });
      return;
    }
    // Domain errors are snake_case codes (e.g. order_not_shipped); anything
    // else is an unexpected failure and must not leak database details.
    if (/^[a-z0-9_]+$/.test(message)) {
      res.status(400).json({ error: message });
      return;
    }
    res.status(500).json({ error: "internal_error" });
  });

  return app;
}
