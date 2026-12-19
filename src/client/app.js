// @ts-check

/**
 * Startup and wiring. `startApp` builds the shared `ctx` (see `context.js`), sets
 * up the world for a host or a guest, binds the input, starts hosting or joining,
 * and starts the frame loop. The game itself lives in the modules it calls:
 * `input.js`, `interact.js`, `chat-input.js`, `panels.js`, `ui-view.js`,
 * `display.js`, `session.js`, `loop.js`, and `harness.js`.
 */

import { addPlayer } from "../shared/world.js";
import { enableLocomotion } from "../shared/locomotion.js";
import { authoredRecipe } from "../shared/world-recipes.js";
import { tutorialDungeon } from "../shared/tutorial-dungeon.js";
import { createSimulation } from "../shared/simulation.js";
import { pickupLine } from "../shared/items.js";
import { worldSeedFromParams } from "../shared/generation.js";
import { completeStartup, failStartup, reportStartup } from "./startup.js";
import { bindPaletteEditor } from "./palette-editor.js";
import { createRenderer } from "./render.js";
import { createContext } from "./context.js";
import { createInput } from "./input.js";
import { startLoop } from "./loop.js";
import { bindTestDriver } from "./test-driver.js";
import { createHarnessApi, exposeHarness } from "./harness.js";
import { registerWorker } from "./offline.js";
import { build } from "./build.js";
import { bindSafeArea } from "./ui-view.js";
import {
  joinSession,
  startAdminList,
  startDiagnostics,
  startHosting,
  startTelemetry,
} from "./session.js";

/** @param {{worldDefinition?:import("../shared/world-builder.js").WorldDefinition}} [startup] */
export async function startApp(startup = {}) {
  reportStartup("world");
  const ctx = createContext();
  const { scene, canvas } = ctx;
  const params = new URL(location.href).searchParams;
  const mediaRandom =
    /** @type {{__musicRandom?:number}} */ (globalThis).__musicRandom;
  if (
    params.has("harness") &&
    typeof mediaRandom === "number"
  ) ctx.music.setRandom(() => mediaRandom);
  bindSafeArea(ctx);
  if (!ctx.isAdmin) {
    const setup = startup.worldDefinition ??
      (params.has("harness")
        ? /** @type {{__worldDefinition?:import('../shared/world-builder.js').WorldDefinition}} */ (globalThis)
          .__worldDefinition
        : undefined);
    const seed = worldSeedFromParams(params);
    const encounters = params.has("harness") && params.has("encounters");
    ctx.simulation = createSimulation(
      setup ??
        (scene.layout === "room"
          ? tutorialDungeon(seed, { encounters })
          : authoredRecipe(params.get("world") === "32" ? 32 : 16, {
            npc: false,
            generator: true,
            seed,
          })),
      {
        combat: !params.has("harness") || params.has("combat"),
        encounters,
        caveMobs: !encounters &&
          (!params.has("harness") || params.has("cave-mobs")),
        combatAudio: !params.has("harness") || params.has("combatAudio"),
        onCombatChange: () => ctx.host?.publish(),
        onPickup(id, tile, kind, count) {
          const line = pickupLine(kind, count);
          if (id === scene.localId) {
            scene.systemLine(line);
            ctx.sounds.own(["pickup"], tile);
          } else {
            ctx.host?.tell(id, line);
            ctx.host?.confirmPickup(id, tile);
          }
        },
      },
    );
    scene.world = ctx.simulation.world;
    ctx.stamina = ctx.simulation.state("self").stamina;
    ctx.simulation.join("self");
  } else enableLocomotion(addPlayer(scene.world, "self"));
  const input = createInput(ctx);
  input.bind();
  reportStartup("graphics", "Setting up WebGL...");
  const swingHandedness =
    new URL(location.href).searchParams.get("swing") === "left"
      ? "left-handed"
      : "right-handed";
  const renderer = ctx.isSynthetic ? null : await createRenderer(canvas, {
    swingHandedness,
    tutorial: ctx.touchQuery?.matches ? "touch" : "keyboard",
    onAsset: (loaded, total) =>
      reportStartup("graphics", `Textures ready: ${loaded}/${total}`),
  });
  const finishLoading = () => {
    scene.loading = null;
    reportStartup("frame");
  };
  if (renderer) {
    bindPaletteEditor(ctx, renderer);
    renderer.ready.then(finishLoading).catch((error) => {
      scene.loading = "Cannot load the game. Reload to try again.";
      failStartup(error);
      scene.telemetry?.("error", { status: "assets-failed" });
      console.error(error);
    });
  } else finishLoading();
  if (ctx.isAdmin && !ctx.joinRoute) startAdminList(ctx);
  else if (!ctx.isAdmin) startHosting(ctx, renderer);
  if (ctx.joinRoute) joinSession(ctx, ctx.joinRoute);
  if (!ctx.isAdmin) startDiagnostics(ctx);
  startTelemetry(ctx);
  ctx.music.start();
  ctx.sfx.start();
  startLoop(ctx, renderer, input, () => {
    canvas.dataset.ready = "true";
    completeStartup();
  });
  exposeHarness(ctx, renderer);
  if (params.has("harness")) {
    bindTestDriver(createHarnessApi(ctx, renderer), {
      world: () => scene.world,
      isGuest: ctx.isAdmin,
      invalidate: () => {
        scene.visibility.sample = "";
      },
      publish: () => {
        ctx.host?.publish();
      },
    });
  }
  // After the first frame is on its way: the worker never delays the game.
  void registerWorker(build);
}
