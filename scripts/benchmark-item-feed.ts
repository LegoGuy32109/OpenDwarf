// Measure one host publication across 20 recipients. Run with Bun from either revision.
import { createHash } from "node:crypto";
import { createPeerItemFeed } from "../src/client/peer-item-feed.js";
import { startHotbar } from "../src/shared/hotbar.js";
import { dropItem } from "../src/shared/items.js";
import { addPlayer } from "../src/shared/world.js";
import { worldBuilder } from "../src/shared/world-builder.js";

const peers = 20;
const warmup = 50;
const samples = 300;
console.log("scenario p50_ms p95_ms p99_ms packet_count sha256");
for (const scenario of ["empty", "stationary", "moving", "changing"]) {
  const { world } = worldBuilder().build();
  const feeds = Array.from({ length: peers }, (_, i) => {
    const player = addPlayer(world, "peer-" + i);
    startHotbar(player);
    return createPeerItemFeed(player.id);
  });
  const views = Array.from({ length: 16 }, (_, offset) => {
    const visible = new Set<string>();
    for (let i = 0; i < 256; i++) {
      if ((i % 16 + offset) % 16 < 8) {
        visible.add(`${i % 16},${Math.floor(i / 16)},0`);
      }
    }
    return visible;
  });
  if (scenario !== "empty") {
    for (let i = 0; i < 256; i++) {
      dropItem(world, { x: i % 16, y: Math.floor(i / 16), z: 1 }, "coal");
    }
  }
  const times: number[] = [];
  const hash = createHash("sha256");
  let packets = 0;
  const messages: string[] = [];
  const channel = { send: (message: string) => messages.push(message) };
  for (let tick = 0; tick < warmup + samples; tick++) {
    if (scenario === "changing") {
      dropItem(world, { x: tick % 16, y: 3, z: 1 }, "coal");
    }
    const offset = scenario === "moving" ? tick : 0;
    const start = performance.now();
    for (const [i, feed] of feeds.entries()) {
      feed(world, views[(i + offset) % views.length], i === 0, channel);
    }
    const elapsed = performance.now() - start;
    if (tick >= warmup) times.push(elapsed);
    for (const message of messages) hash.update(message);
    packets += messages.length;
    messages.length = 0;
  }
  times.sort((a, b) => a - b);
  const ms = (p: number) => times[Math.floor(p * times.length)].toFixed(3);
  console.log(scenario, ms(.5), ms(.95), ms(.99), packets, hash.digest("hex"));
}
