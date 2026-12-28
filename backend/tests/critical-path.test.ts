import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { QueryExecutor } from "../src/db/pool.js";
import { createTestDb } from "./testDb.js";
import { createApp } from "../src/app.js";
import { createSku } from "../src/domain/sku.js";
import { createOrder } from "../src/domain/orders.js";
import { adjustInventory, getInventory } from "../src/domain/inventory.js";
import type { ChannelConnector, NormalizedListing, NormalizedOrderEvent } from "../src/connectors/types.js";

interface FakeState {
  listings: NormalizedListing[];
  orders: NormalizedOrderEvent[];
  pushes: Array<{ externalProductId: string; stock: number }>;
  failPush: boolean;
  pushGate?: Promise<void>;
}

function fakeConnector(state: FakeState): ChannelConnector {
  return {
    channelCode: "woocommerce",
    supportsWebhook: true,
    fetchListings: async () => state.listings,
    fetchOrders: async () => state.orders,
    pushInventoryUpdate: async (input) => {
      if (state.pushGate) await state.pushGate;
      if (state.failPush) throw new Error("upstream timeout");
      state.pushes.push({ externalProductId: input.externalProductId, stock: input.stock });
    },
    handleWebhookPayload: (payload) => {
      if (!payload || typeof payload !== "object" || !("id" in payload)) return null;
      const p = payload as { id: number; status?: string; line_items?: Array<{ product_id: number; quantity: number; price: string }> };
      return {
        eventId: `woocommerce:${p.id}`,
        externalOrderId: String(p.id),
        status: p.status ?? "processing",
        placedAt: new Date("2026-08-01T10:00:00Z"),
        items: (p.line_items ?? []).map((item) => ({
          externalSkuRef: String(item.product_id),
          quantity: item.quantity,
          unitPrice: Number(item.price)
        }))
      };
    }
  };
}

async function seedSeller(db: QueryExecutor): Promise<string> {
  const res = await db.query(`INSERT INTO seller (name, email) VALUES ('S', $1) RETURNING id`, [
    `cp-${Math.random()}@test.dev`
  ]);
  return res.rows[0].id as string;
}

async function connectWoo(
  app: Express,
  sellerId: string
): Promise<{ connectionId: string; listingId: string; skuId: string }> {
  const skuId = await createSku(dbFromApp(app), {
    sellerId,
    internalCode: `SKU-${Math.random().toString(36).slice(2, 8)}`,
    canonicalTitle: "کتونی رانینگ"
  });
  const connected = await request(app).post("/api/connectors/woocommerce/connect").send({
    sellerId,
    credentials: { siteUrl: "https://shop.example.test", consumerKey: "ck", consumerSecret: "cs" }
  });
  expect(connected.status).toBe(201);
  const connectionId = connected.body.id as string;
  const imported = await request(app).post(`/api/connectors/${connectionId}/import-listings`).send({ sellerId });
  expect(imported.status).toBe(201);
  const listingId = imported.body.listings[0].id as string;
  const suggested = await request(app).post(`/api/matching/${listingId}/suggest`).send({});
  expect(suggested.status).toBe(201);
  const accepted = await request(app)
    .post(`/api/matching/suggestions/${suggested.body.suggestions[0].id}/decide`)
    .send({ decision: "accepted" });
  expect(accepted.status).toBe(200);
  return { connectionId, listingId, skuId };
}

function dbFromApp(_app: Express): QueryExecutor {
  return currentDb;
}

let currentDb: QueryExecutor;

describe("reliable channel sync and order/return critical path", () => {
  let db: QueryExecutor;
  let app: Express;
  let sellerId: string;
  let state: FakeState;

  beforeEach(async () => {
    db = await createTestDb();
    currentDb = db;
    sellerId = await seedSeller(db);
    state = {
      listings: [{ externalProductId: "101", title: "کتونی رانینگ", price: 100, stock: 0 }],
      orders: [],
      pushes: [],
      failPush: false
    };
    app = createApp(db, { resolveConnector: () => fakeConnector(state) });
  });

  it("exposes channel credential requirements and validates connect/reconnect", async () => {
    const catalog = await request(app).get("/api/channels");
    expect(catalog.status).toBe(200);
    expect(catalog.body.items.find((c: { code: string }) => c.code === "woocommerce").credentialFields).toEqual([
      "siteUrl",
      "consumerKey",
      "consumerSecret"
    ]);

    const missing = await request(app)
      .post("/api/connectors/woocommerce/connect")
      .send({ sellerId, credentials: { siteUrl: "https://shop.example.test" } });
    expect(missing.status).toBe(400);
    expect(missing.body.error).toContain("missing_credentials");

    const credentials = { siteUrl: "https://shop.example.test", consumerKey: "ck", consumerSecret: "cs" };
    const first = await request(app).post("/api/connectors/woocommerce/connect").send({ sellerId, credentials });
    expect(first.status).toBe(201);
    expect(first.body.configured).toBe(true);
    expect(first.body).not.toHaveProperty("credentials");

    const second = await request(app).post("/api/connectors/woocommerce/connect").send({ sellerId, credentials });
    expect(second.body.id).toBe(first.body.id);
  });

  it("runs connect → map → opening stock → order import → push back → retry → reconcile → disconnect", async () => {
    state.listings = [{ externalProductId: "101", title: "کتونی رانینگ", price: 100, stock: 0 }];
    const { connectionId, listingId, skuId } = await connectWoo(app, sellerId);

    const opening = await request(app)
      .post(`/api/inventory/${skuId}/adjust`)
      .send({ sellerId, changeQty: 5, eventId: "opening-1" });
    expect(opening.status).toBe(200);
    expect(opening.body.quantityOnHand).toBe(5);
    expect(state.pushes.at(-1)).toEqual({ externalProductId: "101", stock: 5 });

    state.orders = [
      {
        eventId: "woocommerce:900",
        externalOrderId: "900",
        status: "processing",
        placedAt: new Date("2026-08-01T10:00:00Z"),
        items: [{ externalSkuRef: "101", quantity: 2, unitPrice: 100 }]
      }
    ];
    const imported = await request(app)
      .post(`/api/connectors/${connectionId}/import-orders`)
      .send({ sellerId });
    expect(imported.status).toBe(201);
    expect(imported.body.created).toBe(1);
    expect((await getInventory(db, skuId))?.quantityOnHand).toBe(3);
    // Order import decremented Master stock, then automatic sync pushed 3 back.
    expect(state.pushes.at(-1)).toEqual({ externalProductId: "101", stock: 3 });

    const duplicate = await request(app)
      .post(`/api/connectors/${connectionId}/import-orders`)
      .send({ sellerId });
    expect(duplicate.body.duplicate).toBe(1);
    expect((await getInventory(db, skuId))?.quantityOnHand).toBe(3);

    // Failed push is visible and retryable without double applying stock.
    state.failPush = true;
    const failedAdjust = await request(app)
      .post(`/api/inventory/${skuId}/adjust`)
      .send({ sellerId, changeQty: -1, eventId: "sale-1" });
    expect(failedAdjust.status).toBe(200);
    const failedJobs = await request(app).get("/api/sync/jobs").query({ sellerId, status: "failed" });
    expect(failedJobs.body.jobs).toHaveLength(1);
    const jobId = failedJobs.body.jobs[0].id as number;
    state.failPush = false;
    const totalPushesBeforeRetry = state.pushes.length;
    const retried = await request(app).post(`/api/sync/jobs/${jobId}/retry`).query({ sellerId });
    expect(retried.status).toBe(200);
    expect(retried.body.job.status).toBe("success");
    expect(state.pushes.length).toBe(totalPushesBeforeRetry + 1);
    expect(state.pushes.at(-1)?.stock).toBe(2);
    const retriedAgain = await request(app).post(`/api/sync/jobs/${jobId}/retry`).query({ sellerId });
    expect(retriedAgain.body.alreadySucceeded).toBe(true);
    expect(state.pushes.length).toBe(totalPushesBeforeRetry + 1);

    // Reconcile reports and then repairs drift.
    await db.query(`UPDATE channel_listing SET channel_stock = 99 WHERE id = $1`, [listingId]);
    const dryRun = await request(app).post("/api/sync/reconcile").send({ sellerId, apply: false });
    expect(dryRun.body.items[0]).toMatchObject({ action: "push_stock", expectedStock: 2, channelStock: 99 });
    const applied = await request(app).post("/api/sync/reconcile").send({ sellerId, apply: true });
    expect(applied.body.pushed.succeeded).toBeGreaterThan(0);
    expect(state.pushes.at(-1)?.stock).toBe(2);

    const metrics = await request(app).get("/api/sync/metrics").query({ sellerId });
    expect(metrics.body.totalJobs).toBeGreaterThanOrEqual(3);
    expect(metrics.body.successRate).toBeGreaterThan(0);
    expect(metrics.body.mismatches).toBe(0);

    const disconnected = await request(app).post(`/api/connectors/${connectionId}/disconnect`).send({ sellerId });
    expect(disconnected.status).toBe(200);
    expect(disconnected.body.status).toBe("disconnected");
    const listing = await db.query(`SELECT is_active FROM channel_listing WHERE id = $1`, [listingId]);
    expect(listing.rows[0].is_active).toBe(false);
    const beforeDisconnectedAdjust = state.pushes.length;
    await request(app).post(`/api/inventory/${skuId}/adjust`).send({ sellerId, changeQty: 1, eventId: "after-disconnect" });
    expect(state.pushes.length).toBe(beforeDisconnectedAdjust);
    const blockedImport = await request(app).post(`/api/connectors/${connectionId}/import-listings`).send({ sellerId });
    expect(blockedImport.status).toBe(409);

    const reconnected = await request(app)
      .post("/api/connectors/woocommerce/connect")
      .send({ sellerId, credentials: { siteUrl: "https://shop.example.test", consumerKey: "ck", consumerSecret: "cs" } });
    expect(reconnected.body.id).toBe(connectionId);
    expect(reconnected.body.disconnectedAt).toBeNull();
  });

  it("replays idempotent sync requests and prevents concurrent retry double-push", async () => {
    state.listings = [{ externalProductId: "101", title: "کتونی رانینگ", stock: 0 }];
    const { skuId } = await connectWoo(app, sellerId);
    const first = await request(app)
      .post(`/api/sync/inventory/${skuId}`)
      .send({ sellerId, idempotencyKey: "same-key" });
    const second = await request(app)
      .post(`/api/sync/inventory/${skuId}`)
      .send({ sellerId, idempotencyKey: "same-key" });
    expect(first.body.results[0].replayed).not.toBe(true);
    expect(second.body.results[0].replayed).toBe(true);
    expect(state.pushes).toHaveLength(1);

    await request(app).post(`/api/inventory/${skuId}/adjust`).send({ sellerId, changeQty: 5, eventId: "opening" });
    state.failPush = true;
    await request(app).post(`/api/inventory/${skuId}/adjust`).send({ sellerId, changeQty: -1, eventId: "fail" });
    const jobs = await request(app).get("/api/sync/jobs").query({ sellerId, status: "failed" });
    const jobId = jobs.body.jobs[0].id as number;
    state.failPush = false;
    let release!: () => void;
    state.pushGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const firstRetry = request(app)
      .post(`/api/sync/jobs/${jobId}/retry`)
      .query({ sellerId })
      .then((response) => response);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const secondRetry = await request(app).post(`/api/sync/jobs/${jobId}/retry`).query({ sellerId });
    expect(secondRetry.status).toBe(409);
    expect(secondRetry.body.error).toBe("sync_job_in_progress");
    release();
    expect((await firstRetry).status).toBe(200);
  });

  it("handles duplicate webhooks, partial failure healing, and cancellation idempotently", async () => {
    state.listings = [{ externalProductId: "101", title: "کتونی رانینگ", stock: 0 }];
    const { connectionId, skuId } = await connectWoo(app, sellerId);
    await request(app).post(`/api/inventory/${skuId}/adjust`).send({ sellerId, changeQty: 10, eventId: "open" });

    const payload = { id: 77, status: "processing", line_items: [{ product_id: 101, quantity: 2, price: "100" }] };
    const concurrent = await Promise.all([
      request(app).post("/api/connectors/woocommerce/webhook").query({ sellerId, channelConnectionId: connectionId }).send(payload),
      request(app).post("/api/connectors/woocommerce/webhook").query({ sellerId, channelConnectionId: connectionId }).send(payload)
    ]);
    expect(concurrent.every((res) => res.status === 201)).toBe(true);
    expect(concurrent.some((res) => res.body.created)).toBe(true);
    const orders = await db.query(`SELECT id, status FROM "order" WHERE seller_id = $1`, [sellerId]);
    expect(orders.rows).toHaveLength(1);
    expect((await getInventory(db, skuId))?.quantityOnHand).toBe(8);

    // Simulate a partial failure: the order row exists but its stock deduction
    // and ledger entry were never committed.
    const orderId = orders.rows[0].id as string;
    await db.query(`UPDATE "order" SET status = 'processing' WHERE id = $1`, [orderId]);
    await db.query(`DELETE FROM inventory_ledger WHERE reference_id = $1 AND reason = 'order'`, [orderId]);
    await db.query(`DELETE FROM processed_event WHERE event_id = $1`, [`order:${orderId}:${skuId}`]);
    await db.query(`UPDATE inventory SET quantity_on_hand = 10 WHERE sku_id = $1`, [skuId]);
    const healed = await createOrder(db, {
      sellerId,
      channelConnectionId: connectionId,
      externalOrderId: "77",
      status: "processing",
      placedAt: new Date(),
      items: [{ skuId, quantity: 2, unitPrice: 100 }],
      inventorySync: async () => undefined
    });
    expect(healed.created).toBe(false);
    expect((await getInventory(db, skuId))?.quantityOnHand).toBe(8);
    const replayed = await createOrder(db, {
      sellerId,
      channelConnectionId: connectionId,
      externalOrderId: "77",
      status: "processing",
      placedAt: new Date(),
      items: [{ skuId, quantity: 2, unitPrice: 100 }],
      inventorySync: async () => undefined
    });
    expect(replayed.orderId).toBe(orderId);
    expect((await getInventory(db, skuId))?.quantityOnHand).toBe(8);

    const cancelled = await request(app).patch(`/api/orders/${orderId}/status`).send({ sellerId, status: "cancelled" });
    expect(cancelled.status).toBe(200);
    expect((await getInventory(db, skuId))?.quantityOnHand).toBe(10);
    const cancelAgain = await request(app).patch(`/api/orders/${orderId}/status`).send({ sellerId, status: "cancelled" });
    expect(cancelAgain.status).toBe(409);
    expect((await getInventory(db, skuId))?.quantityOnHand).toBe(10);
  });

  it("records return dispositions, idempotent replay, return healing, and full status history", async () => {
    state.listings = [{ externalProductId: "101", title: "کتونی رانینگ", stock: 0 }];
    const { connectionId, skuId } = await connectWoo(app, sellerId);
    await request(app).post(`/api/inventory/${skuId}/adjust`).send({ sellerId, changeQty: 10, eventId: "open" });
    const created = await createOrder(db, {
      sellerId,
      channelConnectionId: connectionId,
      externalOrderId: "ret-1",
      placedAt: new Date(),
      items: [{ skuId, quantity: 4, unitPrice: 100 }],
      inventorySync: async () => undefined
    });
    const item = await db.query(`SELECT id FROM order_item WHERE order_id = $1`, [created.orderId]);
    const orderItemId = item.rows[0].id as string;
    await request(app).patch(`/api/orders/${created.orderId}/status`).send({ sellerId, status: "processing" });
    const shipped = await request(app)
      .patch(`/api/orders/${created.orderId}/status`)
      .send({ sellerId, status: "shipped", trackingCode: "IR-1", note: "تحویل پست" });
    expect(shipped.status).toBe(200);

    const pushesBefore = state.pushes.length;
    const body = {
      sellerId,
      orderId: created.orderId,
      reason: "خرابی بسته",
      idempotencyKey: "return-key-1",
      items: [
        { orderItemId, quantity: 2, disposition: "restock" }
      ]
    };
    const first = await request(app).post("/api/returns").send(body);
    expect(first.status).toBe(201);
    expect(first.body.items[0]).toMatchObject({ quantity: 2, restock: true });
    expect((await getInventory(db, skuId))?.quantityOnHand).toBe(8);
    expect(state.pushes.length).toBe(pushesBefore + 1);

    const replay = await request(app).post("/api/returns").send(body);
    expect(replay.status).toBe(201);
    expect(replay.body.id).toBe(first.body.id);
    expect((await getInventory(db, skuId))?.quantityOnHand).toBe(8);
    expect(state.pushes.length).toBe(pushesBefore + 1);

    const history = await request(app).get(`/api/orders/${created.orderId}/history`).query({ sellerId });
    expect(history.status).toBe(200);
    expect(history.body.items.map((h: { toStatus: string }) => h.toStatus)).toEqual([
      "new",
      "processing",
      "shipped",
      "returned"
    ]);

    const other = await seedSeller(db);
    const foreign = await request(app)
      .post("/api/returns")
      .send({ ...body, sellerId: other, idempotencyKey: "foreign" });
    expect(foreign.status).toBe(404);
  });

  it("keeps damaged/write-off returns out of sellable stock and serializes concurrent adjustments", async () => {
    const skuId = await createSku(db, { sellerId, internalCode: "ADJ-1", canonicalTitle: "کالا", initialStock: 5 });
    await Promise.all([
      adjustInventory(db, { skuId, changeQty: -1, reason: "order", eventId: "a" }, { sync: async () => undefined }),
      adjustInventory(db, { skuId, changeQty: -1, reason: "order", eventId: "b" }, { sync: async () => undefined })
    ]);
    expect((await getInventory(db, skuId))?.quantityOnHand).toBe(3);
    const doubleApply = await adjustInventory(
      db,
      { skuId, changeQty: -1, reason: "order", eventId: "a" },
      { sync: async () => undefined }
    );
    expect(doubleApply.quantityOnHand).toBe(3);

    const { connectionId } = await connectWoo(app, sellerId);
    const damagedSku = await createSku(db, { sellerId, internalCode: "DMG-1", canonicalTitle: "کالای آسیب‌دیده", initialStock: 10 });
    const order = await createOrder(db, {
      sellerId,
      channelConnectionId: connectionId,
      externalOrderId: "dmg-1",
      status: "shipped",
      placedAt: new Date(),
      items: [{ skuId: damagedSku, quantity: 3, unitPrice: 100 }],
      inventorySync: async () => undefined
    });
    const item = await db.query(`SELECT id FROM order_item WHERE order_id = $1`, [order.orderId]);
    const returned = await request(app).post("/api/returns").send({
      sellerId,
      orderId: order.orderId,
      items: [{ orderItemId: item.rows[0].id, quantity: 3, disposition: "write_off" }]
    });
    expect(returned.status).toBe(201);
    expect(returned.body.items[0]).toMatchObject({ disposition: "write_off", restock: false });
    expect((await getInventory(db, damagedSku))?.quantityOnHand).toBe(7);
    expect(state.pushes).toHaveLength(0);
  });

  it("creates and lists SKUs for onboarding and applies idempotent manual opening adjustments", async () => {
    const created = await request(app).post("/api/skus").send({
      sellerId,
      internalCode: "ONBOARD-1",
      canonicalTitle: "محصول نمونه",
      initialStock: 7
    });
    expect(created.status).toBe(201);
    expect(created.body.quantityOnHand).toBe(7);
    const duplicate = await request(app).post("/api/skus").send({
      sellerId,
      internalCode: "ONBOARD-1",
      canonicalTitle: "محصول تکراری"
    });
    expect(duplicate.status).toBe(409);
    const listed = await request(app).get("/api/skus").query({ sellerId });
    expect(listed.body.items).toHaveLength(1);
    const adjusted = await request(app)
      .post(`/api/inventory/${created.body.id}/adjust`)
      .send({ sellerId, changeQty: 3, eventId: "open-2" });
    expect(adjusted.body.quantityOnHand).toBe(10);
    const replay = await request(app)
      .post(`/api/inventory/${created.body.id}/adjust`)
      .send({ sellerId, changeQty: 3, eventId: "open-2" });
    expect(replay.body.quantityOnHand).toBe(10);
  });
});
