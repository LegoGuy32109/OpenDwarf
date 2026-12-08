// Entry point for `bun run od <command>`. See scripts/od-cli.ts for the commands.
// The production token comes only from `.env.prod`, so a local token is never sent to production.
import { readFile } from "node:fs/promises";

import { runOd, tokenFromEnvFile } from "./od-cli.ts";

async function readEnvFile(name: string): Promise<string | undefined> {
  try {
    return tokenFromEnvFile(
      await readFile(new URL(`../${name}`, import.meta.url), "utf8"),
    );
  } catch {
    return undefined;
  }
}

const args = process.argv.slice(2);
const token = args.includes("--prod")
  ? await readEnvFile(".env.prod")
  : process.env.OD_OWNER_TOKEN || await readEnvFile(".env");

process.exit(
  await runOd(args, {
    fetch,
    token,
    out: (line) => console.log(line),
    err: (line) => console.error(line),
  }),
);
