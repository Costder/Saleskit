import nextEnv from "@next/env";
import pg from "pg";

nextEnv.loadEnvConfig(process.cwd());

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required to repair the local Ops queue.");
}

const transactionError = "Cannot read properties of undefined (reading 'session')";
const quotaPrefix = "Local Codex usage limit reached.";

const { Client } = pg;
const client = new Client({ connectionString: process.env.DATABASE_URL });

try {
  await client.connect();
  await client.query("begin");

  const recovered = await client.query(
    `update tasks
     set status = 'resolved',
         output_ref = concat('Resolved after transaction binding repair. Original diagnostic: ', output_ref),
         updated_at = now()
     where status = 'human_flagged'
       and output_ref = $1
     returning id`,
    [transactionError],
  );

  const requeued = await client.query(
    `update tasks
     set status = 'queued',
         output_ref = concat('Queued after the expired Local Codex usage window. Previous diagnostic: ', output_ref),
         updated_at = now()
     where status = 'human_flagged'
       and output_ref like $1
       and created_at < now() - interval '12 hours'
     returning id`,
    [`${quotaPrefix}%`],
  );

  await client.query("commit");
  console.log(
    `Recovered ${recovered.rowCount} fixed transaction task${recovered.rowCount === 1 ? "" : "s"}; requeued ${requeued.rowCount} expired Local Codex task${requeued.rowCount === 1 ? "" : "s"}. No model was invoked.`,
  );
} catch (error) {
  await client.query("rollback").catch(() => {});
  throw error;
} finally {
  await client.end();
}
