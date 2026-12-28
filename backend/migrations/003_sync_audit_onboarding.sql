-- Hamgam — reliable sync, order audit trail and return disposition.
-- Idempotent: AUTO_MIGRATE replays this file on every backend start.

-- ============ Sync job idempotency, replay and latency metrics ============
ALTER TABLE sync_job ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(200);
ALTER TABLE sync_job ADD COLUMN IF NOT EXISTS reference_id UUID;
ALTER TABLE sync_job ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ;
ALTER TABLE sync_job ADD COLUMN IF NOT EXISTS duration_ms INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS idx_sync_job_idempotency_key
    ON sync_job(idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sync_job_seller_created
    ON sync_job(seller_id, created_at DESC);

-- ============ Channel connection lifecycle ============
ALTER TABLE channel_connection ADD COLUMN IF NOT EXISTS disconnected_at TIMESTAMPTZ;

-- ============ Order status audit trail ============
CREATE TABLE IF NOT EXISTS order_status_history (
    id              BIGSERIAL PRIMARY KEY,
    order_id        UUID NOT NULL REFERENCES "order"(id) ON DELETE CASCADE,
    seller_id       UUID NOT NULL REFERENCES seller(id) ON DELETE CASCADE,
    from_status     VARCHAR(30),
    to_status       VARCHAR(30) NOT NULL,
    source          VARCHAR(30) NOT NULL DEFAULT 'manual',
    note            TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_status_history_order
    ON order_status_history(order_id, created_at, id);
CREATE INDEX IF NOT EXISTS idx_order_status_history_seller
    ON order_status_history(seller_id, created_at DESC);

-- ============ Return idempotency and stock disposition ============
ALTER TABLE return_request ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(200);
ALTER TABLE return_item ADD COLUMN IF NOT EXISTS disposition VARCHAR(20) NOT NULL DEFAULT 'restock';

CREATE UNIQUE INDEX IF NOT EXISTS idx_return_request_order_idempotency
    ON return_request(order_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
