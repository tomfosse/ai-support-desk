import express from "express";
import { config } from "./config.js";
import { pool } from "./db.js";

const app = express();

app.use(express.json());

app.get("/health", async (_req, res) => {
  await pool.query("select 1");
  res.json({ status: "ok" });
});

app.listen(config.port, () => {
  console.log(`Support desk listening on port ${config.port}`);
});
