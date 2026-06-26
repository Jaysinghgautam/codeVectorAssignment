// Seed script: generates 200,000 products using a single SQL statement (unnest trick).
// This is fast because it avoids per-row round trips.
import { pool } from './db.js';

const CATEGORIES = ['Electronics', 'Clothing', 'Books', 'Home & Garden', 'Sports', 'Toys', 'Beauty', 'Automotive', 'Food', 'Music'];
const TOTAL = 200_000;

async function seed() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS products (
        id          BIGSERIAL PRIMARY KEY,
        name        TEXT NOT NULL,
        category    TEXT NOT NULL,
        price       NUMERIC(10,2) NOT NULL,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    // Index for the paginated query: (created_at DESC, id DESC) + category filter
    await client.query(`CREATE INDEX IF NOT EXISTS idx_products_created_id ON products (created_at DESC, id DESC)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_products_category_created_id ON products (category, created_at DESC, id DESC)`);

    const existing = await client.query('SELECT COUNT(*) FROM products');
    if (parseInt(existing.rows[0].count) >= TOTAL) {
      console.log('Already seeded.'); return;
    }

    console.log(`Inserting ${TOTAL} products...`);

    // Build arrays for unnest — one SQL round trip for all 200k rows
    const names = [], categories = [], prices = [], createdAts = [];
    const now = Date.now();

    for (let i = 0; i < TOTAL; i++) {
      names.push(`Product ${i + 1}`);
      categories.push(CATEGORIES[i % CATEGORIES.length]);
      prices.push(((Math.random() * 999) + 1).toFixed(2));
      // Spread created_at across the last 2 years so pagination is meaningful
      createdAts.push(new Date(now - Math.random() * 2 * 365 * 24 * 3600 * 1000).toISOString());
    }

    await client.query(`
      INSERT INTO products (name, category, price, created_at, updated_at)
      SELECT * FROM unnest(
        $1::text[], $2::text[], $3::numeric[], $4::timestamptz[]
      ) AS t(name, category, price, created_at)
      CROSS JOIN (SELECT now()) AS u(updated_at)
    `, [names, categories, prices, createdAts]);

    console.log('Seeded successfully.');
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch(err => { console.error(err); process.exit(1); });
