/**
 * Runnable entry point for the backend HTTP server (npm run dev:api / npm start).
 * Opens the local SQLite database file and starts Fastify listening on PORT (default 3001).
 */
import path from "node:path";
import { buildApp } from "./app.js";

const port = Number(process.env.PORT ?? 3001);
const dbPath =
  process.env.TIN_THIMBLE_DB ??
  path.resolve(process.cwd(), "tin-thimble.sqlite");

const app = await buildApp({ dbPath, seed: true });
await app.listen({ port, host: "0.0.0.0" });
console.log(`Tin Thimble API listening on http://localhost:${port}`);
