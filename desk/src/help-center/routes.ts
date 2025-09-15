import { Router } from "express";
import { z } from "zod";
import { pool } from "../db.js";

export const helpCenterRouter = Router();

const searchQuerySchema = z.object({
  q: z.string().trim().min(2).max(500),
  limit: z.coerce.number().int().min(1).max(5).default(3),
});

helpCenterRouter.get("/search", async (req, res) => {
  const { q, limit } = searchQuerySchema.parse(req.query);
  const { rows } = await pool.query(
    `with query as (
       select to_tsquery('english', replace(plainto_tsquery('english', $1)::text, '&', '|')) as terms
     )
     select a.slug, a.title, a.category, a.body,
       round(ts_rank(a.search_vector, query.terms)::numeric, 3)::float8 as relevance
     from help_articles a, query
     where a.search_vector @@ query.terms
     order by relevance desc
     limit $2`,
    [q, limit],
  );
  res.json({ articles: rows });
});

helpCenterRouter.get("/articles", async (_req, res) => {
  const { rows } = await pool.query(`select slug, title, category from help_articles order by category, title`);
  res.json({ articles: rows });
});
