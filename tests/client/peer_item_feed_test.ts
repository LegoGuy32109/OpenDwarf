import { expect, test } from "bun:test";
import { createPeerItemFeed } from "../../src/client/peer-item-feed.js";
import { addChest } from "../../src/shared/containers.js";
import { startHotbar } from "../../src/shared/hotbar.js";
import { addStack, dropItem, inventoryOf } from "../../src/shared/items.js";
import { addPlayer } from "../../src/shared/world.js";
import { createOpenField } from "../shared/fixtures.ts";

test("an item feed follows the viewer's sight and sends only their equipment", () => {
  const world = createOpenField();
  const viewer = addPlayer(world, "viewer");
  const other = addPlayer(world, "other");
  startHotbar(viewer);
  addStack(inventoryOf(other), "diamond", 2);
  const tile = { x: 5, y: 5, z: 1 };
  dropItem(world, tile, "coal");
  const visible = new Set<string>();
  const packets: unknown[] = [];
  const channel = { send: (data: string) => packets.push(JSON.parse(data)) };
  const publish = createPeerItemFeed(viewer.id);
  publish(world, visible, false, channel);
  const initial = packets.splice(0);
  expect(initial).toEqual([
    { type: "items", entries: [] },
    { type: "item-sources", containers: [], traders: [] },
    {
      type: "inventory",
      stacks: [{ kind: "pickaxe", count: 1 }, {
        kind: "stone sword",
        count: 1,
      }],
    },
    { type: "held", kind: "pickaxe" },
    {
      type: "hotbar",
      bar: {
        slots: ["stone sword", "pickaxe", null],
        active: 1,
        pending: null,
      },
    },
  ]);
  publish(world, visible, false, channel);
  expect(packets).toEqual([]);

  visible.add("5,5,0");
  publish(world, visible, false, channel);
  const revealed = {
    type: "items",
    entries: [{ ...tile, stacks: [{ kind: "coal", count: 1 }], stamps: [1] }],
  };
  expect(packets.splice(0)).toEqual([revealed]);
  visible.clear();
  publish(world, visible, false, channel);
  expect(packets.splice(0)).toEqual([{ type: "items", entries: [] }]);
  publish(world, visible, true, channel);
  expect(packets.splice(0)).toEqual([revealed]);

  createPeerItemFeed(viewer.id)(world, visible, false, channel);
  expect(packets).toEqual(initial);
});

test("retry sends the remaining item updates after an interrupted publication", () => {
  const world = createOpenField();
  const viewer = addPlayer(world, "viewer");
  startHotbar(viewer);
  const publish = createPeerItemFeed(viewer.id);
  const visible = new Set<string>();
  const delivered: string[] = [];
  let interrupted = true;
  const channel = {
    send(data: string) {
      const { type } = JSON.parse(data);
      if (type === "inventory" && interrupted) {
        interrupted = false;
        throw new Error("interrupted");
      }
      delivered.push(type);
    },
  };
  expect(() => publish(world, visible, false, channel)).toThrow("interrupted");
  expect(delivered).toEqual(["items", "item-sources"]);
  publish(world, visible, false, channel);
  expect(delivered).toEqual([
    "items",
    "item-sources",
    "inventory",
    "held",
    "hotbar",
  ]);
});

test("a visible stack change retries after a failed send; a hidden change sends nothing", () => {
  const world = createOpenField();
  const viewer = addPlayer(world, "viewer");
  const publish = createPeerItemFeed(viewer.id);
  const tile = { x: 5, y: 5, z: 1 };
  const sight = new Set(["5,5,0"]);
  const packets: string[] = [];
  const channel = { send: (data: string) => packets.push(data) };
  dropItem(world, tile, "coal");
  publish(world, sight, false, channel);
  packets.length = 0;

  dropItem(world, { ...tile, x: 9 }, "diamond");
  publish(world, sight, false, channel);
  expect(packets).toEqual([]);
  dropItem(world, tile, "coal");
  expect(() =>
    publish(world, sight, false, {
      send() {
        throw new Error("channel closed");
      },
    })
  ).toThrow("channel closed");
  publish(world, sight, false, channel);
  expect(packets.map((packet) => JSON.parse(packet))).toEqual([{
    type: "items",
    entries: [{ ...tile, stacks: [{ kind: "coal", count: 2 }], stamps: [3] }],
  }]);
});

test("visible containers reveal contents only while the viewer can inspect them", () => {
  const world = createOpenField();
  const viewer = addPlayer(world, "viewer", { x: 3, y: 5, z: 1 });
  const chest = { x: 5, y: 5, z: 1, title: "Chest", facingLeft: false };
  const contents = [{ kind: "diamond", count: 7 }];
  const id = addChest(world, { ...chest, stacks: contents });
  const publish = createPeerItemFeed(viewer.id);
  const visible = new Set(["5,5,0"]);
  const packets: Record<string, unknown>[] = [];
  const channel = { send: (data: string) => packets.push(JSON.parse(data)) };
  const last = () =>
    packets.filter(({ type }) => type === "item-sources").at(-1)?.containers;
  publish(world, visible, false, channel);
  expect(last()).toEqual([{ ...chest, id, type: "chest" }]);
  viewer.x++;
  publish(world, visible, false, channel);
  expect(last()).toEqual([{ ...chest, id, type: "chest", stacks: contents }]);
  viewer.z++;
  publish(world, visible, true, channel);
  expect(last()).toEqual([{ ...chest, id, type: "chest" }]);
});
