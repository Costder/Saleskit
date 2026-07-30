import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";

import * as schema from "./schema";

let dbInstance: ReturnType<typeof drizzle> | undefined;
let poolInstance: Pool | undefined;
let activeConnectionString: string | undefined;

function isLoopbackHost(connectionString: string): boolean {
  try {
    return ["127.0.0.1", "::1", "localhost"].includes(
      new URL(connectionString).hostname,
    );
  } catch {
    return false;
  }
}

export function databasePoolConfig(connectionString: string): PoolConfig {
  const local = isLoopbackHost(connectionString);

  return {
    connectionString,
    // Keep room for a local dev server and the production preview on this laptop.
    max: local ? 1 : 10,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 5_000,
    allowExitOnIdle: true,
  };
}

export function getDb() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required");
  }

  if (!dbInstance || activeConnectionString !== connectionString) {
    if (poolInstance) void poolInstance.end();
    poolInstance = new Pool(databasePoolConfig(connectionString));
    dbInstance = drizzle({ client: poolInstance, schema });
    activeConnectionString = connectionString;
  }

  return dbInstance;
}
