import { Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { AppError } from "./lib/errors.ts";

export function registerErrorHandler(app: Hono): Hono {
  app.onError((err, c) => {
    if (err instanceof AppError) {
      return c.json(
        {
          error: err.message,
          details: err.details,
        },
        err.statusCode as ContentfulStatusCode
      );
    }

    console.error("Unhandled error:", err);
    return c.json({ error: "Error interno del servidor" }, 500);
  });

  return app;
}

export function createApp(): Hono {
  const app = new Hono();
  return registerErrorHandler(app);
}
