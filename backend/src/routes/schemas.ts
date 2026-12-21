import { z } from "zod";

/** Shared request validators so every route scopes data to one seller the same way. */
export const sellerIdSchema = z.string().uuid();
export const sellerQuerySchema = z.object({ sellerId: sellerIdSchema });
export const sellerBodySchema = z.object({ sellerId: sellerIdSchema });
