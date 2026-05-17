import { execFileSync } from "node:child_process";

const containerName =
  process.env.DB_CONTAINER_NAME ?? "alpha-invest-council-postgres";
const dbName = process.env.DB_NAME ?? "alpha_invest_council";
const dbUser = process.env.DB_USER ?? "postgres";
const maxWaitMs = Number(process.env.DB_WAIT_TIMEOUT_MS ?? "30000");
const retryDelayMs = Number(process.env.DB_WAIT_RETRY_MS ?? "1000");

function runDocker(args: string[]): string {
  return execFileSync("docker", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function checkServerReady(): void {
  runDocker([
    "exec",
    containerName,
    "pg_isready",
    "-U",
    dbUser,
    "-d",
    "postgres",
  ]);
}

async function waitForServerReady(): Promise<void> {
  const startedAt = Date.now();
  let lastError: unknown;

  while (Date.now() - startedAt < maxWaitMs) {
    try {
      checkServerReady();
      return;
    } catch (error) {
      lastError = error;
      await sleep(retryDelayMs);
    }
  }

  const details =
    lastError instanceof Error ? ` Last error: ${lastError.message}` : "";
  throw new Error(
    `Timed out waiting for PostgreSQL in container '${containerName}' after ${maxWaitMs}ms.${details}`,
  );
}

function databaseExists(): boolean {
  const output = runDocker([
    "exec",
    containerName,
    "psql",
    "-U",
    dbUser,
    "-d",
    "postgres",
    "-tAc",
    `SELECT 1 FROM pg_database WHERE datname = '${dbName}'`,
  ]);

  return output === "1";
}

function createDatabase(): void {
  runDocker([
    "exec",
    containerName,
    "psql",
    "-U",
    dbUser,
    "-d",
    "postgres",
    "-c",
    `CREATE DATABASE "${dbName}"`,
  ]);
}

try {
  await waitForServerReady();

  if (databaseExists()) {
    console.log(`Database '${dbName}' already exists.`);
  } else {
    createDatabase();
    console.log(`Created database '${dbName}'.`);
  }
} catch (error) {
  const message =
    error instanceof Error ? error.message : "Unknown Docker error";
  console.error(
    `Failed to ensure local database '${dbName}' in container '${containerName}'.`,
  );
  console.error(message);
  process.exit(1);
}
