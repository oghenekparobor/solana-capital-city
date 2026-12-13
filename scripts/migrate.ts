import "./env";
import { migrate, pool } from "../lib/db";

migrate()
  .then(() => console.log("Database schema is up to date."))
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool().end());
