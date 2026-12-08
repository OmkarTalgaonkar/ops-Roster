import { spawn } from "node:child_process";
import { DATABASE_URL, ensurePostgres, run } from "./ensure-postgres";

async function main() {
  await ensurePostgres();
  await run("npx", ["prisma", "generate"]);
  await run("npx", ["prisma", "db", "push", "--skip-generate"]);
  await run("npx", ["tsx", "prisma/seed.ts", "--if-empty"]);

  const child = spawn("npx", ["next", "dev", "--turbopack"], {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL },
  });

  const stop = (signal: NodeJS.Signals) => {
    child.kill(signal);
  };

  process.on("SIGINT", () => stop("SIGINT"));
  process.on("SIGTERM", () => stop("SIGTERM"));
  child.on("exit", (code) => process.exit(code ?? 0));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
