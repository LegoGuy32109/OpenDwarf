// Run affected unit tests, plus tests that read their inputs from disk.
//   bun run test:changed [--base main]
import { dirname, relative, resolve } from "node:path";
import ts from "typescript";
import { runCommand } from "./run-command.ts";

const root = resolve(import.meta.dir, "..");
const unitDirs = ["tests/lint", "tests/shared", "tests/client", "tests/server"];
const always = new Set([
  "tests/server/build_index_test.ts",
  "tests/server/migrations_test.ts",
  "tests/server/orca_script_test.ts",
  "tests/server/store_turso_test.ts",
]);

async function git(args: string[]) {
  const result = await runCommand("git", args, { cwd: root });
  if (!result.success) {
    throw new Error(new TextDecoder().decode(result.stderr).trim());
  }
  return new TextDecoder().decode(result.stdout);
}

const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== "--base" || !args[1])) {
  throw new Error("Usage: bun run test:changed [--base main]");
}
const base = (await git(["merge-base", "HEAD", args[1] ?? "main"])).trim();
const [diff, untracked] = await Promise.all([
  git(["diff", "--no-renames", "--name-only", "-z", base, "--"]),
  git(["ls-files", "--others", "--exclude-standard", "-z"]),
]);
const changed = new Set((diff + untracked).split("\0").filter(Boolean));
const graph = new Map<string, string[]>();
const options: ts.CompilerOptions = {
  allowJs: true,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
};

function dependencies(file: string): string[] {
  const cached = graph.get(file);
  if (cached) return cached;
  const path = resolve(root, file);
  const source = ts.sys.readFile(path);
  const imports = source
    ? ts.preProcessFile(source, true, true).importedFiles
    : [];
  const targets = imports.flatMap(({ fileName }) => {
    if (!fileName.startsWith(".")) return [];
    const target = ts.resolveModuleName(fileName, path, options, ts.sys)
      .resolvedModule?.resolvedFileName;
    return [relative(root, target ?? resolve(dirname(path), fileName))];
  });
  graph.set(file, targets);
  return targets;
}

function affected(file: string, seen = new Set<string>()): boolean {
  if (changed.has(file)) return true;
  if (seen.has(file)) return false;
  seen.add(file);
  return dependencies(file).some((target) => affected(target, seen));
}

// Changes to configuration or runtime inputs can affect a test without an import edge.
const runAll = [...changed].some((file) =>
  /^\.(?:npmrc|bun-version)$|^(?:bun\.lock|bunfig\.toml|package\.json|tsconfig\.json)$|fixtures\/|^migrations\//
    .test(file)
);
const files = unitDirs.flatMap((dir) =>
  [...new Bun.Glob("**/*_test.ts").scanSync({ cwd: resolve(root, dir) })]
    .map((file) => `${dir}/${file}`)
);
const selected = files.filter((file) =>
  runAll || file.startsWith("tests/lint/") || always.has(file) || affected(file)
);
const child = Bun.spawn(
  [
    process.execPath,
    "--no-env-file",
    "test",
    ...selected.map((file) => "./" + file),
  ],
  { cwd: root, stdin: "inherit", stdout: "inherit", stderr: "inherit" },
);
process.exit(await child.exited);
