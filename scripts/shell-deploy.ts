// The production release checks and deploy history, with commands injected for tests.
import type { Store } from "../src/server/store.ts";

export const VERCEL_PACKAGE = "vercel@68.9.0";
export const VERCEL_SCOPE = "legoguy32109s-projects";
export const VERCEL_PROJECT = "opendwarf";

export interface DeployResult {
  success: boolean;
  code: number;
  /** The deployment returned by the CLI. */
  stdout: string;
}

/** Every command the deploy runs. Tests replace them. */
export interface DeployCommands {
  /** `git status --porcelain` lines; empty when the tree is clean. */
  dirtyFiles(): Promise<string[]>;
  /** The full SHA of HEAD. */
  headCommit(): Promise<string>;
  /**
   * Versions this checkout carries that `od-prod` has not applied, or null when `od-prod` cannot
   * be asked because `.env.prod` is missing.
   */
  pendingProductionMigrations(): Promise<string[] | null>;
  /** The files that would be uploaded, before exclusions. */
  trackedFiles(): Promise<string[]>;
  /** The repository upload exclusions. */
  excludes(): Promise<string[]>;
  /** Runs the deploy CLI using the operator’s authenticated Vercel session. */
  deploy(args: string[]): Promise<DeployResult>;
  /** The store of `od-prod`. Not called in a dry run. */
  store(): Store;
}

export interface DeployOptions {
  dryRun: boolean;
  note: string;
}

export class DeployRefused extends Error {}

/** The arguments of the deploy CLI. */
export function deployArgs(): string[] {
  return [
    "--yes",
    VERCEL_PACKAGE,
    "deploy",
    "--project",
    VERCEL_PROJECT,
    "--scope",
    VERCEL_SCOPE,
    "--prod",
    "--yes",
    "--json",
  ];
}

/** True when an upload exclusion matches a path prefix or a `*` pattern. */
export function isExcluded(path: string, excludes: string[]): boolean {
  return excludes.some((entry) => {
    const bare = entry.replace(/^\.\//, "").replace(/\/$/, "");
    if (bare.includes("*")) {
      const pattern = bare.split("*").map((part) =>
        part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")
      ).join("[^/]*");
      // The operator-owned deploy glob is escaped before stars expand to bounded path segments.
      // fallow-ignore-next-line security-sink
      return new RegExp(`^${pattern}$`).test(path);
    }
    return path === bare || path.startsWith(`${bare}/`);
  });
}

/** Read Vercel's deployment response without depending on progress output. */
export function parseDeployOutput(
  stdout: string,
): { revisionId?: string; productionUrl?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return {};
  }
  if (typeof parsed !== "object" || parsed === null) return {};
  const result = parsed as {
    deployment?: { id?: unknown; url?: unknown };
    id?: unknown;
    url?: unknown;
  };
  const id = result.deployment?.id ?? result.id;
  const url = result.deployment?.url ?? result.url;
  return {
    revisionId: typeof id === "string" && /^dpl_[a-zA-Z0-9]+$/.test(id)
      ? id
      : undefined,
    productionUrl: typeof url === "string" && url ? url : undefined,
  };
}

/**
 * Checks the refusal rules, then deploys and records. A dry run checks and prints, and runs no
 * deploy and writes no record. Returns the lines to print.
 */
export async function runShellDeploy(
  commands: DeployCommands,
  options: DeployOptions,
): Promise<string[]> {
  const dirty = await commands.dirtyFiles();
  if (dirty.length) {
    throw new DeployRefused(
      `Refusing to deploy: the working tree is dirty (${dirty.length} path(s)). ` +
        `Commit or stash first, so the record names the commit that was deployed.\n${
          dirty.slice(0, 10).join("\n")
        }`,
    );
  }
  const pending = await commands.pendingProductionMigrations();
  if (pending === null && !options.dryRun) {
    throw new DeployRefused(
      "Refusing to deploy: .env.prod is missing, so od-prod's migrations cannot be checked.",
    );
  }
  if (pending?.length) {
    throw new DeployRefused(
      `Refusing to deploy: od-prod has not applied ${pending.length} migration(s) this checkout carries: ${
        pending.join(", ")
      }.\nRun \`bun run db:migrate:prod\` first, then deploy again.`,
    );
  }
  const commit = await commands.headCommit();

  if (options.dryRun) {
    const excludes = await commands.excludes();
    const files = (await commands.trackedFiles())
      .filter((path) => !isExcluded(path, excludes));
    return [
      `Dry run: nothing is deployed or recorded.`,
      pending === null
        ? `Migration check skipped: .env.prod is missing. A real deploy refuses without it.`
        : `Migration check: od-prod has no pending migration.`,
      `Would deploy commit ${commit} to ${VERCEL_SCOPE}/${VERCEL_PROJECT} as production.`,
      `Command: npx ${deployArgs().join(" ")}`,
      `Upload: ${files.length} eligible tracked file(s) before Vercel defaults; excluded: ${
        excludes.join(", ") || "(none)"
      }.`,
      ...files.map((path) => `  ${path}`),
      `Would record a Shell deploy: commit ${commit}, Vercel deployment ID, note ${
        JSON.stringify(options.note)
      }.`,
    ];
  }

  const result = await commands.deploy(deployArgs());
  if (!result.success) {
    throw new Error(
      `Vercel deploy exited with ${result.code}; no Shell deploy was recorded.\n${result.stdout}`,
    );
  }
  const { revisionId, productionUrl } = parseDeployOutput(result.stdout);
  if (!revisionId) {
    throw new Error(
      `The deploy succeeded but the CLI printed no deployment ID, so no Shell deploy was recorded.\n${result.stdout}`,
    );
  }
  const record = await commands.store().recordShellDeploy({
    commit,
    denoRevision: revisionId,
    note: options.note,
  });
  return [
    `Deployed revision ${revisionId}${
      productionUrl ? ` to ${productionUrl}` : ""
    }.`,
    `Recorded Shell deploy: commit ${record.commit}, revision ${record.denoRevision}.`,
  ];
}
