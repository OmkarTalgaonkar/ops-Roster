import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";

export const DATABASE_URL =
  "postgresql://postgres:postgres@localhost:5433/ops_roster";

const databaseDir = path.join(process.cwd(), "data/pg");
const port = 5433;

function portOpen() {
  return new Promise<boolean>((resolve) => {
    const socket = net.connect(port, "127.0.0.1");
    const done = (open: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(open);
    };
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

export async function ensurePostgres() {
  process.env.DATABASE_URL = DATABASE_URL;
  if (await portOpen()) return;

  const postgres = new EmbeddedPostgres({
    databaseDir,
    user: "postgres",
    password: "postgres",
    port,
    persistent: true,
    onLog: () => {},
    onError: (error) => {
      const message = error instanceof Error ? error.message : String(error);
      if (message.trim()) console.error(message);
    },
  });

  if (!fs.existsSync(path.join(databaseDir, "PG_VERSION"))) {
    await postgres.initialise();
  }

  await postgres.start();

  const admin = postgres.getPgClient("postgres");
  await admin.connect();
  const existing = await admin.query(
    "SELECT 1 FROM pg_database WHERE datname = $1",
    ["ops_roster"],
  );
  if (existing.rowCount === 0) {
    await admin.query("CREATE DATABASE ops_roster");
  }
  await admin.end();
}

export function run(command: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      env: { ...process.env, DATABASE_URL },
    });
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(" ")} exited ${code}`));
    });
  });
}
