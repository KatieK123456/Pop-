import pg from "pg";
import dotenv from "dotenv";
dotenv.config();

const { Pool, types } = pg;

// Keep DATE columns (rental start and end dates) as plain "2026-12-03" text.
// Otherwise they turn into JavaScript dates at midnight, and time zones can shift them a day.
types.setTypeParser(1082, (value) => value);

export const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  password: process.env.DB_PASSWORD,
  port: process.env.DB_PORT,
});
