import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import type { QueryExecutor } from "../db/pool.js";
import { createOrder } from "../domain/orders.js";
import { syncInventoryToChannels } from "../domain/listingSync.js";
import { WooCommerceConnector } from "../connectors/woocommerce.js";
import { BasalamConnector } from "../connectors/basalam.js";
import { InstagramConnector } from "../connectors/instagram.js";
import type { ChannelConnector, NormalizedOrderEvent } from "../connectors/types.js";
import { createConnectorForChannel } from "../connectors/factory.js";
import {
  connectChannel,
  disconnectChannel,
  getConnectionSummary,
  importChannelListings,
  importChannelOrders,
  listChannelCatalog
} from "../domain/channelLifecycle.js";
import { sellerQuerySchema } from "./schemas.js";

const manualOrderSchema = z.object({
  sellerId: z.string().uuid(),
  channelConnectionId: z.string().uuid(),
  externalOrderId: z.string().min(1),
  customerName: z.string().optional(),
  customerPhone: z.string().optional(),
  items: z
    .array(z.object({ skuId: z.string().uuid(), quantity: z.number().int().positive(), unitPrice: z.number().nonnegative() }))
    .min(1)
});

/**
 * Resolves a connector's `externalSkuRef` (product/variant id) to an internal
 * Master SKU id via `channel_listing`. Unmatched listings are skipped —
 * consistent with the human-in-the-loop matching flow (docs/architecture.md §3).
 */
async function resolveOrderEventToOrder(
  db: QueryExecutor,
  sellerId: string,
  channelConnectionId: string,
  event: NormalizedOrderEvent,
  resolveConnector: (channelCode: string, credentials: unknown) => ChannelConnector
) {
  const items: Array<{ skuId: string; quantity: number; unitPrice: number }> = [];
  for (const item of event.items) {
    const [externalProductId, externalVariantId] = item.externalSkuRef.split(":");
    const listing = await db.query(
      `SELECT sku_id FROM channel_listing
       WHERE channel_connection_id = $1 AND external_product_id = $2
         AND (external_variant_id = $3 OR ($3 IS NULL AND external_variant_id IS NULL))
         AND sku_id IS NOT NULL`,
      [channelConnectionId, externalProductId, externalVariantId ?? null]
    );
    if (listing.rowCount === 0) continue; // not matched yet — surfaced via unmatched listing UI, not blocking order capture
    items.push({ skuId: listing.rows[0].sku_id, quantity: item.quantity, unitPrice: item.unitPrice });
  }

  return createOrder(db, {
    sellerId,
    channelConnectionId,
    externalOrderId: event.externalOrderId,
    status: event.status,
    statusSource: "channel_webhook",
    customerName: event.customerName,
    customerPhone: event.customerPhone,
    totalAmount: event.totalAmount,
    placedAt: event.placedAt,
    items,
    inventorySync: (skuId) => syncInventoryToChannels(db, skuId, resolveConnector)
  });
}

const webhookSchema = z.object({ sellerId: z.string().uuid(), channelConnectionId: z.string().uuid() });

const connectSchema = z.object({
  sellerId: z.string().uuid(),
  channelCode: z.enum(["basalam", "woocommerce", "instagram"]),
  credentials: z.record(z.unknown()).optional()
});

const connectionActionSchema = z.object({
  sellerId: z.string().uuid()
});

export function connectorsRouter(
  db: QueryExecutor,
  resolveConnector: (channelCode: string, credentials: unknown) => ChannelConnector = createConnectorForChannel
): Router {
  const router = Router();

  router.get("/channels", async (_req, res, next) => {
    try {
      res.json({ items: await listChannelCatalog(db) });
    } catch (err) {
      next(err);
    }
  });

  router.get("/connectors", async (req, res, next) => {
    try {
      const { sellerId } = sellerQuerySchema.parse(req.query);
      const connections = await db.query(
        `SELECT cc.id, ch.code, ch.display_name, cc.status, cc.last_synced_at, cc.last_error, cc.disconnected_at
         FROM channel_connection cc
         JOIN channel ch ON ch.id = cc.channel_id
         WHERE cc.seller_id = $1
         ORDER BY ch.display_name`,
        [sellerId]
      );
      res.json({
        items: connections.rows.map((connection) => ({
          id: connection.id,
          code: connection.code,
          displayName: connection.display_name,
          status: connection.status,
          lastSyncedAt: connection.last_synced_at,
          lastError: connection.last_error,
          disconnectedAt: connection.disconnected_at ?? null
        }))
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/connectors/:channelCode/connect", async (req, res, next) => {
    try {
      const { channelCode } = z.object({ channelCode: z.enum(["basalam", "woocommerce", "instagram"]) }).parse(req.params);
      const parsed = connectSchema.parse({ ...req.body, channelCode });
      const connection = await connectChannel(db, {
        sellerId: parsed.sellerId,
        channelCode,
        credentials: parsed.credentials ?? {}
      });
      res.status(201).json(connection);
    } catch (err) {
      next(err);
    }
  });

  router.post("/connectors/:connectionId/disconnect", async (req, res, next) => {
    try {
      const { connectionId } = z.object({ connectionId: z.string().uuid() }).parse(req.params);
      const { sellerId } = connectionActionSchema.parse(req.body);
      const connection = await disconnectChannel(db, sellerId, connectionId);
      res.json(connection);
    } catch (err) {
      next(err);
    }
  });

  router.post("/connectors/:connectionId/import-listings", async (req, res, next) => {
    try {
      const { connectionId } = z.object({ connectionId: z.string().uuid() }).parse(req.params);
      const { sellerId } = connectionActionSchema.parse(req.body);
      const result = await importChannelListings(db, sellerId, connectionId, resolveConnector);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post("/connectors/:connectionId/import-orders", async (req, res, next) => {
    try {
      const { connectionId } = z.object({ connectionId: z.string().uuid() }).parse(req.params);
      const parsed = connectionActionSchema.extend({ since: z.string().datetime().optional() }).parse(req.body);
      const result = await importChannelOrders(
        db,
        parsed.sellerId,
        connectionId,
        resolveConnector,
        parsed.since
      );
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get("/connectors/:connectionId", async (req, res, next) => {
    try {
      const { connectionId } = z.object({ connectionId: z.string().uuid() }).parse(req.params);
      const { sellerId } = sellerQuerySchema.parse(req.query);
      res.json(await getConnectionSummary(db, sellerId, connectionId));
    } catch (err) {
      next(err);
    }
  });

  // Webhook channels share the same capture pipeline: parse payload → resolve
  // matched listings → idempotent order creation.
  type WebhookConnector = ChannelConnector & { handleWebhookPayload(payload: unknown): NormalizedOrderEvent | null };
  function webhookHandler(connector: WebhookConnector) {
    return async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { sellerId, channelConnectionId } = webhookSchema.parse(req.query);
        const connection = await db.query(
          `SELECT 1 FROM channel_connection cc
           JOIN channel ch ON ch.id = cc.channel_id
           WHERE cc.id = $1 AND cc.seller_id = $2 AND cc.disconnected_at IS NULL`,
          [channelConnectionId, sellerId]
        );
        if (connection.rowCount === 0) {
          res.status(404).json({ error: "connection_not_found" });
          return;
        }
        const event = connector.handleWebhookPayload(req.body);
        if (!event) {
          res.status(200).json({ ignored: true });
          return;
        }
        const result = await resolveOrderEventToOrder(db, sellerId, channelConnectionId, event, resolveConnector);
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    };
  }

  router.post(
    "/connectors/woocommerce/webhook",
    webhookHandler(new WooCommerceConnector({ siteUrl: "", consumerKey: "", consumerSecret: "" }))
  );
  router.post("/connectors/basalam/webhook", webhookHandler(new BasalamConnector({ accessToken: "" })));

  router.post("/connectors/instagram/manual-order", async (req, res, next) => {
    try {
      const parsed = manualOrderSchema.parse(req.body);
      const connector = new InstagramConnector();
    const event = connector.submitManualOrder(parsed);
      const result = await createOrder(db, {
        sellerId: parsed.sellerId,
        channelConnectionId: parsed.channelConnectionId,
        externalOrderId: event.externalOrderId,
        status: event.status,
        statusSource: "manual",
        customerName: event.customerName,
        customerPhone: event.customerPhone,
        totalAmount: event.totalAmount,
        placedAt: event.placedAt,
        items: parsed.items,
        inventorySync: (skuId) => syncInventoryToChannels(db, skuId, resolveConnector)
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
