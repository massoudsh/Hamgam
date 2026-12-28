import type { NextFunction, Request, Response } from "express";
import { performance } from "node:perf_hooks";

export interface RequestLogLine {
  level: "info" | "error";
  msg: "http.request";
  method: string;
  path: string;
  status: number;
  durationMs: number;
  requestId: string;
  traceId: string | null;
  sellerId: string | null;
  timestamp: string;
}

/**
 * Minimal structured logger (one JSON object per HTTP request) so logs can be
 * ingested without a vendor SDK. `traceId` is propagated from the optional
 * W3C `traceparent` header and echoed as `x-trace-id` — a dependency-free
 * OpenTelemetry-compatible baseline for HTTP spans. Set `LOG_REQUESTS=false`
 * in tests if needed.
 */
export function observabilityMiddleware(logger: (line: RequestLogLine) => void = defaultLogger) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (process.env.LOG_REQUESTS === "false" || (process.env.NODE_ENV === "test" && process.env.LOG_REQUESTS !== "true")) {
      next();
      return;
    }
    const started = performance.now();
    const requestId = String(req.headers["x-request-id"] ?? crypto.randomUUID());
    const traceparent = String(req.headers["traceparent"] ?? "");
    const traceId = /^00-([0-9a-f]{32})-/.exec(traceparent)?.[1] ?? null;
    res.setHeader("x-request-id", requestId);
    if (traceId) res.setHeader("x-trace-id", traceId);

    res.on("finish", () => {
      const line: RequestLogLine = {
        level: res.statusCode >= 500 ? "error" : "info",
        msg: "http.request",
        method: req.method,
        path: req.originalUrl.split("?")[0],
        status: res.statusCode,
        durationMs: Math.round(performance.now() - started),
        requestId,
        traceId,
        sellerId: typeof req.query.sellerId === "string" ? req.query.sellerId : null,
        timestamp: new Date().toISOString()
      };
      logger(line);
    });
    next();
  };
}

function defaultLogger(line: RequestLogLine): void {
  const output = JSON.stringify(line);
  if (line.level === "error") console.error(output);
  else console.log(output);
}

/** Records a database query span for latency diagnosis without external deps. */
export async function withDbSpan<T>(
  db: { query: (text: string, params?: unknown[]) => Promise<T> },
  operation: string,
  run: () => Promise<T>
): Promise<T> {
  const started = performance.now();
  try {
    const result = await run();
    if (process.env.LOG_REQUESTS !== "false" && process.env.NODE_ENV !== "test") {
      console.log(
        JSON.stringify({
          level: "info",
          msg: "db.query",
          operation,
          durationMs: Math.round(performance.now() - started),
          timestamp: new Date().toISOString()
        })
      );
    }
    return result;
  } catch (err) {
    if (process.env.LOG_REQUESTS !== "false" && process.env.NODE_ENV !== "test") {
      console.error(
        JSON.stringify({
          level: "error",
          msg: "db.query",
          operation,
          durationMs: Math.round(performance.now() - started),
          error: err instanceof Error ? err.message : "unknown_error",
          timestamp: new Date().toISOString()
        })
      );
    }
    throw err;
  }
}
