import process from "node:process";

/** Start a fixture on a free port and read its address from stdout. */
export async function startShellProcess(script: string, args: string[] = []) {
  const child = Bun.spawn(
    [process.execPath, "--no-env-file", `tests/e2e/${script}`, ...args],
    { stdout: "pipe", stderr: "inherit" },
  );
  const reader = child.stdout.pipeThrough(new TextDecoderStream()).getReader();
  async function stop() {
    child.kill("SIGTERM");
    await child.exited;
  }

  try {
    let output = "";
    while (!output.includes("\n")) {
      const { done, value } = await reader.read();
      if (done) throw new Error(`${script} exited before reporting its port`);
      output += value;
    }
    const { port } = JSON.parse(output.slice(0, output.indexOf("\n")));
    return { origin: `http://127.0.0.1:${port}`, stop };
  } catch (error) {
    await stop();
    throw error;
  } finally {
    reader.releaseLock();
  }
}
