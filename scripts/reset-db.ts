import { DATABASE_URL, ensurePostgres, run } from "./ensure-postgres";

async function main() {
  await ensurePostgres();
  process.env.DATABASE_URL = DATABASE_URL;
  await run("npx", ["prisma", "generate"]);
  await run("npx", ["prisma", "db", "push", "--skip-generate", "--accept-data-loss"]);
  await run("npx", ["tsx", "prisma/seed.ts"]);
  console.log("Database reset and seeded for December 2026.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
