type OutputMode = "pipe" | "inherit" | "ignore";

interface CommandOptions {
  cwd?: string;
  input?: string | Uint8Array;
  stdout?: OutputMode;
  stderr?: OutputMode;
}

/** Buffer the output of a finite command while both output streams are drained. */
export async function runCommand(
  command: string,
  args: string[],
  options: CommandOptions = {},
) {
  const child = Bun.spawn([command, ...args], {
    cwd: options.cwd,
    stdin: options.input === undefined ? "ignore" : Buffer.from(options.input),
    stdout: options.stdout ?? "pipe",
    stderr: options.stderr ?? "pipe",
  });
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    outputBytes(child.stdout),
    outputBytes(child.stderr),
  ]);
  return { code, success: code === 0, stdout, stderr };
}

async function outputBytes(stream: ReadableStream<Uint8Array> | undefined) {
  return stream
    ? new Uint8Array(await new Response(stream).arrayBuffer())
    : new Uint8Array();
}
