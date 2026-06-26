import Fastify from "fastify";
import cors from "@fastify/cors";
import "dotenv/config";
import { pool } from "./db.js";

const app = Fastify({ logger: false });
await app.register(cors, { origin: "*" });
 
app.get("/products", async (req, reply) => {
  const { category, cursor, limit = 20 } = req.query;
  const pageSize = Math.min(parseInt(limit) || 20, 100);

  // cursor is base64-encoded JSON: { created_at, id }
  let cursorData = null;
  if (cursor) {
    try {
      cursorData = JSON.parse(Buffer.from(cursor, "base64").toString());
    } catch {
      return reply.status(400).send({ error: "Invalid cursor" });
    }
  }

  const params = [];
  const conditions = [];

  if (category) {
    params.push(category);
    conditions.push(`category = $${params.length}`);
  }

  if (cursorData) {
    params.push(cursorData.created_at, cursorData.id);
    // Rows "before" the cursor in newest-first order:
    // either strictly older, or same timestamp but lower id
    conditions.push(
      `(created_at, id) < ($${params.length - 1}::timestamptz, $${params.length})`,
    );
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  params.push(pageSize + 1); // fetch one extra to know if there's a next page

  const { rows } = await pool.query(
    `SELECT id, name, category, price, created_at, updated_at
     FROM products
     ${where}
     ORDER BY created_at DESC, id DESC
     LIMIT $${params.length}`,
    params,
  );

  const hasNext = rows.length > pageSize;
  if (hasNext) rows.pop();

  const nextCursor = hasNext
    ? Buffer.from(
        JSON.stringify({
          created_at: rows.at(-1).created_at,
          id: rows.at(-1).id,
        }),
      ).toString("base64")
    : null;

  return { data: rows, nextCursor };
});

// Categories list for the filter UI
app.get("/categories", async () => {
  const { rows } = await pool.query(
    "SELECT DISTINCT category FROM products ORDER BY category",
  );
  return rows.map((r) => r.category);
});

const port = process.env.PORT || 3000;
await app.listen({ port, host: "0.0.0.0" });
console.log(`Server running on port ${port}`);
