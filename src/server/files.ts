import { cwd, env } from "node:process";
import { pathToFileURL } from "node:url";

/** Vercel includes the shell files under the project root in its function bundle. */
export const shellRoot = env.VERCEL === "1"
  ? pathToFileURL(`${cwd()}/`)
  : new URL("../../", import.meta.url);
