// Deploy the linked Vercel project and record its deployment in od-prod.
import { createClient } from "@tursodatabase/serverless/compat";
import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import process from "node:process";
import {
  appliedLedger,
  migrationHistory,
  pendingAgainst,
} from "../src/server/migrations.ts";
import { createTursoStore } from "../src/server/store.ts";
import {
  type DeployCommands,
  DeployRefused,
  runShellDeploy,
} from "./shell-deploy.ts";

const ENV_PROD = new URL("../.env.prod", import.meta.url);
const VERCEL_IGNORE = new URL("../.vercelignore", import.meta.url);

async function git(args: string[]): Promise<string> {
  const command = Bun.spawn(["git", ...args], {
    stdout: "pipe",
    stderr: "inherit",
  });
  const output = await new Response(command.stdout).text();
  if (await command.exited) throw new Error(`git ${args[0]} failed`);
  return output;
}

let database: ReturnType<typeof createClient> | undefined;

async function checkProductionMigrations(): Promise<string[] | null> {
  const file = Bun.file(ENV_PROD);
  if (!await file.exists()) return null;
  const config = parseEnv(await file.text());
  if (!config.TURSO_DB_URL || !config.TURSO_DB_TOKEN) {
    throw new DeployRefused(
      "TURSO_DB_URL and TURSO_DB_TOKEN are missing from .env.prod",
    );
  }
  database = createClient({
    url: config.TURSO_DB_URL,
    authToken: config.TURSO_DB_TOKEN,
  });
  try {
    return pendingAgainst(
      await migrationHistory(),
      await appliedLedger(database),
    )
      .map((migration) => migration.version);
  } catch {
    throw new DeployRefused(
      "Could not check the production Turso migration ledger.",
    );
  }
}

const commands: DeployCommands = {
  async dirtyFiles() {
    return (await git(["status", "--porcelain"])).split("\n").filter(Boolean);
  },
  async headCommit() {
    return (await git(["rev-parse", "HEAD"])).trim();
  },
  pendingProductionMigrations: checkProductionMigrations,
  async trackedFiles() {
    return (await git(["ls-files"])).split("\n").filter(Boolean);
  },
  async excludes() {
    return (await readFile(VERCEL_IGNORE, "utf8")).split(/\r?\n/)
      .map((line) => line.trim()).filter((line) =>
        line && !line.startsWith("#")
      );
  },
  async deploy(args) {
    const command = Bun.spawn(["npx", ...args], {
      stdout: "pipe",
      stderr: "inherit",
    });
    const stdout = (await new Response(command.stdout).text()).trim();
    const code = await command.exited;
    return { success: code === 0, code, stdout };
  },
  store() {
    if (!database) throw new Error("production client is not open");
    return createTursoStore(database);
  },
};

if (import.meta.main) {
  const args = process.argv.slice(2);
  const noteAt = args.indexOf("--note");
  try {
    const lines = await runShellDeploy(commands, {
      dryRun: args.includes("--dry-run"),
      note: noteAt >= 0 ? (args[noteAt + 1] ?? "") : "",
    });
    console.log(lines.join("\n"));
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Deploy failed");
    process.exitCode = 1;
  }
}
