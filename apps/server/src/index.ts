import { serve } from "@hono/node-server";
import { seed } from "@ticketflow/db/seed";
import { createServerApp } from "./app.ts";

const app = createServerApp();

// Auto-seed en el arranque si la base de datos está vacía
seed().catch((err) => {
  console.error("Error al ejecutar seed inicial:", err);
});

const rawPort = (process.env.PORT ?? "").trim();
const parsedPort = rawPort.length > 0 ? Number(rawPort) : Number.NaN;
const port =
  Number.isInteger(parsedPort) && parsedPort >= 0 && parsedPort <= 65535 ? parsedPort : 3000;

if (typeof Bun === "undefined") {
  serve({
    fetch: app.fetch,
    port,
  });
}

console.log(`🚀 TicketFlow Backend corriendo en http://localhost:${port}`);

export default {
  port,
  fetch: app.fetch,
};
