import { test } from "bun:test";
import { assert, assertEquals } from "@std/assert";
import { addPlayer } from "../../src/shared/world.js";
import { createFixtureWorld as createWorld } from "../../src/shared/world-builder.js";
import { createAuthoredWorld } from "../../src/shared/authored-terrain.js";
import { createVisibility } from "../../src/shared/visibility.js";
import {
  encodeChunks,
  MAX_REVEAL_CHUNKS,
} from "../../src/shared/chunk-wire.js";
import { packVisibility } from "../../src/shared/visibility-wire.js";
import {
  decodeChat,
  decodeControl,
  decodeMotion,
  decodeMusicCue,
  decodeSounds,
  decodeState,
  encodeMotionPlayers,
  encodeWorld,
  MAX_PACKET_BYTES,
  parsePacket,
} from "../../src/shared/wire.js";
import { MAX_SOUND_ENTRIES, MAX_SOUND_TAGS } from "../../src/shared/sound.js";

test("wire parser rejects malformed, non-string and UTF8 oversized payloads", () => {
  assertEquals(parsePacket('{"type":"resync"}'), { type: "resync" });
  assertEquals(parsePacket("{"), null);
  assertEquals(parsePacket("null"), null);
  assertEquals(parsePacket("[]"), null);
  assertEquals(parsePacket({ type: "resync" }), null);
  assertEquals(
    parsePacket(JSON.stringify({ text: "x".repeat(MAX_PACKET_BYTES) })),
    null,
  );
  const unicode = JSON.stringify({ text: "🙂".repeat(MAX_PACKET_BYTES / 3) });
  assert(unicode.length < MAX_PACKET_BYTES);
  assert(new TextEncoder().encode(unicode).byteLength > MAX_PACKET_BYTES);
  assertEquals(parsePacket(unicode), null);
});

function snapshot(edge = 16) {
  const world = createAuthoredWorld(edge);
  addPlayer(world, "guest");
  return {
    type: "state" as const,
    attempt: "attempt-1",
    viewRevision: 1,
    sightRevision: 2,
    acknowledgedSequence: 0,
    mode: "entity" as "entity" | "master",
    playerId: "guest",
    world: encodeWorld(world),
    reveal: encodeChunks(world.chunks),
    visibility: packVisibility(createVisibility()) as
      | ReturnType<typeof packVisibility>
      | null,
    chat: [] as Array<{
      id: string;
      x: number;
      y: number;
      z: number;
      text?: string;
      expiresTick?: number;
    }>,
  };
}

test("wire snapshots validate both authored areas and master mode", () => {
  for (const edge of [16, 32]) {
    const packet = snapshot(edge);
    assert(decodeState(packet));
    packet.mode = "master";
    assertEquals(decodeState(packet), null);
    packet.visibility = null;
    assert(decodeState(packet));
  }
});

test("wire full-state rejection is atomic for terrain, masks and entities", () => {
  const valid = snapshot();
  const chunk = valid.reveal["0,0"];
  const invalid = [
    { ...valid, reveal: { "0,0": "AQE=" } },
    { ...valid, reveal: { "0,0": "AwD/" } },
    { ...valid, reveal: { "00,0": chunk } },
    { ...valid, reveal: { "-0,0": chunk } },
    { ...valid, reveal: { "9999999,0": chunk } },
    { ...valid, reveal: ["0,0"] },
    { ...valid, reveal: undefined },
    {
      ...valid,
      reveal: Object.fromEntries(
        Array.from(
          { length: MAX_REVEAL_CHUNKS + 1 },
          (_, i) => [`${i},0`, chunk],
        ),
      ),
    },
    { ...valid, visibility: { ...valid.visibility, visible: "broken mask" } },
    {
      ...valid,
      visibility: { ...valid.visibility, visible: { "0,0": "AA==" } },
    },
    { ...valid, playerId: "missing" },
    {
      ...valid,
      world: {
        ...valid.world,
        players: {
          guest: { ...valid.world.players.guest, x: NaN },
        },
      },
    },
  ];
  const before = structuredClone(valid);
  for (const value of invalid) assertEquals(decodeState(value), null);
  assertEquals(valid, before);
  const parsed = decodeState({
    ...valid,
    hidden: "omit",
    world: { ...valid.world, simulation: "omit" },
  });
  assert(parsed);
  assertEquals(Object.hasOwn(parsed, "hidden"), false);
  assertEquals(Object.hasOwn(parsed.world, "simulation"), false);
});

test("wire rejects coercion, nonfinite positions and unsafe counters", () => {
  const valid = snapshot();
  const motion = {
    type: "motion",
    attempt: valid.attempt,
    viewRevision: 1,
    sightRevision: 2,
    tick: 100,
    acknowledgedSequence: 20,
    players: valid.world.players,
  };
  assert(decodeMotion(motion));
  for (const tick of [Infinity, NaN, -1, 1.5, "100", 2 ** 53]) {
    assertEquals(decodeMotion({ ...motion, tick }), null);
  }
  for (const x of [Infinity, NaN, "7", -(2 ** 24) - 1, 2 ** 24 + 1]) {
    assertEquals(
      decodeMotion({
        ...motion,
        players: {
          guest: { ...valid.world.players.guest, x },
        },
      }),
      null,
    );
  }
  assertEquals(decodeMotion({ ...motion, attempt: "" }), null);
  assertEquals(decodeMotion({ ...motion, sightRevision: -1 }), null);
  assertEquals(
    decodeMotion({
      ...motion,
      players: {
        guest: { ...valid.world.players.guest, z: 0.5 },
      },
    }),
    null,
  );
});

test("motion has full coordinate precision and strips simulation/chat fields", () => {
  const world = createWorld();
  const player = addPlayer(world, "guest");
  Object.assign(player, {
    x: 7.123456789,
    previousX: 6,
    previousY: 7,
    message: "private text",
    typing: true,
    messageUntil: 100,
    free: true,
    sprinting: true,
    vx: 0.2,
    vy: 0,
  });
  const encoded = encodeMotionPlayers(world.players);
  assertEquals(encoded.guest.x, 7.123456789);
  for (
    const field of [
      "previousX",
      "previousY",
      "message",
      "typing",
      "messageUntil",
    ]
  ) {
    assertEquals(Object.hasOwn(encoded.guest, field), false);
  }
  const decoded = decodeMotion({
    type: "motion",
    attempt: "attempt",
    viewRevision: 0,
    sightRevision: 0,
    tick: 0,
    acknowledgedSequence: 0,
    players: encoded,
  });
  assert(decoded);
  assertEquals(decoded.players.guest.sprinting, true);
  assertEquals(decoded.players.guest.message, "");
  assertEquals(decoded.players.guest.typing, false);
  assertEquals(decoded.players.guest.x, player.x);
});

test("motion rejects invalid stair moves and entity key mismatches", () => {
  const valid = snapshot();
  const motion = {
    type: "motion",
    attempt: "attempt",
    viewRevision: 0,
    sightRevision: 0,
    tick: 0,
    acknowledgedSequence: 0,
    players: valid.world.players,
  };
  const move = {
    origin: { x: 7, y: 7, z: 0 },
    target: { x: 8, y: 7, z: 1 },
    startPosition: { x: 7.4, y: 7, z: 0 },
    startTick: 0,
    durationTicks: 10,
    sequence: 0,
  };
  assert(
    decodeMotion({
      ...motion,
      players: { guest: { ...valid.world.players.guest, move } },
    }),
  );
  assertEquals(
    decodeMotion({
      ...motion,
      players: {
        guest: {
          ...valid.world.players.guest,
          move: { ...move, durationTicks: 0 },
        },
      },
    }),
    null,
  );
  assertEquals(
    decodeMotion({
      ...motion,
      players: {
        guest: {
          ...valid.world.players.guest,
          move: { ...move, target: { x: 8, y: 7, z: Infinity } },
        },
      },
    }),
    null,
  );
  assertEquals(
    decodeMotion({
      ...motion,
      players: { guest: { ...valid.world.players.guest, id: "other" } },
    }),
    null,
  );
});

test("chat validates each record and does not accept client expiry clocks", () => {
  const record = {
    id: "speaker",
    x: 7,
    y: 7,
    z: 4,
    text: "hello",
    expiresTick: 100,
  };
  const packet = {
    type: "chat",
    attempt: "attempt",
    viewRevision: 0,
    sightRevision: 0,
    tick: 1,
    chat: [record],
  };
  assert(decodeChat(packet));
  const localClock = decodeChat({
    ...packet,
    chat: [{ ...record, expiresAt: Infinity, name: "hidden name" }],
  });
  assert(localClock);
  assertEquals(Object.hasOwn(localClock.chat[0], "expiresAt"), false);
  assertEquals(Object.hasOwn(localClock.chat[0], "name"), false);
  for (
    const bad of [
      { ...record, text: "x".repeat(241) },
      { ...record, expiresTick: undefined },
      { ...record, expiresTick: -1 },
      { ...record, text: undefined },
      { ...record, z: 9 },
      { ...record, bubbles: [{ text: "", expiresTick: 5 }] },
      { ...record, bubbles: [{ text: "x".repeat(41), expiresTick: 5 }] },
      {
        ...record,
        bubbles: [{ text: "hi", expiresTick: 5, group: 1, part: 0 }],
      },
      {
        ...record,
        bubbles: [{
          text: "hi",
          expiresTick: 5,
          group: 1,
          part: 2,
          parts: 2,
        }],
      },
      { ...record, bubbles: Array(4).fill({ text: "a", expiresTick: 5 }) },
      { ...record, bubbles: [{ text: "a", expiresTick: -1 }] },
      { ...record, text: undefined, talking: true, bubbles: [] },
    ]
  ) assertEquals(decodeChat({ ...packet, chat: [bad] }), null);
  const stacked = decodeChat({
    ...packet,
    chat: [{
      ...record,
      bubbles: [
        { text: "hi", expiresTick: 90, hidden: 1, group: 3, part: 1, parts: 2 },
        { text: "hello", expiresTick: 100 },
      ],
    }],
  });
  assertEquals(stacked?.chat[0].bubbles, [
    {
      text: "hi",
      expiresTick: 90,
      group: 3,
      part: 1,
      parts: 2,
    },
    { text: "hello", expiresTick: 100 },
  ]);
  assertEquals(decodeChat({ ...packet, chat: [record, record] }), null);
  const state = snapshot();
  state.chat = [{ ...record, x: NaN }];
  assertEquals(decodeState(state), null);
});

test("control requires integer octants, bounded strings, and proper types", () => {
  assert(decodeControl({ type: "input", dx: 0, dy: 0, sequence: 20 }));
  assert(decodeControl({
    type: "input",
    dx: 0,
    dy: 0,
    sequence: 20,
    sprint: true,
  }));
  assertEquals(
    decodeControl({ type: "input", dx: 0, dy: 0, sequence: 20, sprint: 1 }),
    null,
  );
  assert(decodeControl({ type: "ping", id: "ping-id" }));
  assert(decodeControl({ type: "resync" }));
  assert(decodeControl({ type: "talk", npc: "npc-ulgar", choice: "buys" }));
  for (const sale of [{ all: true }, { kind: "iron ore" }]) {
    assert(
      decodeControl({ type: "talk", npc: "npc-ulgar", choice: "sale", sale }),
    );
  }
  for (
    const value of [
      { type: "input", dx: 0.1, dy: 0, sequence: 20 },
      { type: "input", dx: "1", dy: 0, sequence: 20 },
      { type: "input", dx: 1, dy: 0, sequence: -1 },
      { type: "typing", typing: "true" },
      { type: "message", text: "x".repeat(241) },
      { type: "mode", mode: "admin" },
      { type: "talk", npc: "npc-ulgar" },
      { type: "talk", npc: 7, choice: "buys" },
      { type: "talk", npc: "npc-ulgar", choice: "x".repeat(25) },
      { type: "talk", npc: "npc-ulgar", choice: "sale", sale: {} },
      { type: "talk", npc: "npc-ulgar", choice: "sale", sale: { all: 1 } },
      { type: "talk", npc: "npc-ulgar", choice: "sale", sale: "coal" },
      { type: "talk", npc: "npc-ulgar", choice: "sale", sale: null },
      { type: "unknown" },
      null,
    ]
  ) assertEquals(decodeControl(value), null);
});

test("wire state requires an own local-player entry", () => {
  const value = snapshot();
  for (const playerId of ["toString", "hasOwnProperty", "__defineGetter__"]) {
    assertEquals(decodeState({ ...value, playerId }), null);
  }
});

test("sounds accept bounded events and reject anything malformed", () => {
  const sound = {
    tags: ["step", "walk", "iron ore"],
    x: 12.5,
    y: -3,
    z: 1,
    tick: 40,
    seen: false,
  };
  assertEquals(decodeSounds({ type: "sounds", list: [sound] }), [sound]);
  assertEquals(decodeSounds({ type: "sounds", list: [] }), []);
  const bad = (change: Record<string, unknown>) =>
    decodeSounds({ type: "sounds", list: [{ ...sound, ...change }] });
  assertEquals(decodeSounds(null), null);
  assertEquals(decodeSounds({ type: "mining", list: [sound] }), null);
  assertEquals(decodeSounds({ type: "sounds" }), null);
  assertEquals(decodeSounds({ type: "sounds", list: sound }), null);
  assertEquals(
    decodeSounds({
      type: "sounds",
      list: Array(MAX_SOUND_ENTRIES + 1).fill(sound),
    }),
    null,
  );
  assertEquals(
    decodeSounds({
      type: "sounds",
      list: Array(MAX_SOUND_ENTRIES).fill(sound),
    })?.length,
    MAX_SOUND_ENTRIES,
  );
  assertEquals(bad({ tags: [] }), null);
  assertEquals(bad({ tags: "step" }), null);
  assertEquals(bad({ tags: Array(MAX_SOUND_TAGS + 1).fill("step") }), null);
  assertEquals(bad({ tags: ["step", 3] }), null);
  assertEquals(bad({ tags: ["step", ""] }), null);
  assertEquals(bad({ tags: ["x".repeat(33)] }), null);
  assertEquals(bad({ tags: ["bad\ntag"] }), null);
  assertEquals(bad({ x: "1" }), null);
  assertEquals(bad({ x: Infinity }), null);
  assertEquals(bad({ y: 1e12 }), null);
  assertEquals(bad({ z: -1 }), null);
  assertEquals(bad({ z: 99 }), null);
  assertEquals(bad({ tick: -1 }), null);
  assertEquals(bad({ tick: 1.5 }), null);
  assertEquals(bad({ tick: Number.MAX_SAFE_INTEGER + 1 }), null);
  assertEquals(bad({ seen: 1 }), null);
  assertEquals(bad({ seen: undefined }), null);
});

test("a music heartbeat carries the host's position on a tick, both or neither", () => {
  const cue = {
    type: "music",
    key: "music/a.ogg",
    hash: "0123456789ab",
    startTick: 1200,
  };
  assertEquals(decodeMusicCue({ ...cue, atTick: 1400, position: 10.25 }), {
    key: "music/a.ogg",
    hash: "0123456789ab",
    startTick: 1200,
    atTick: 1400,
    position: 10.25,
  });
  for (
    const bad of [
      { ...cue, atTick: 1400 },
      { ...cue, position: 3 },
      { ...cue, atTick: -1, position: 3 },
      { ...cue, atTick: 1400, position: -0.5 },
      { ...cue, atTick: 1400, position: NaN },
      { ...cue, atTick: 1400, position: "3" },
      { ...cue, atTick: 1400, position: 24 * 60 * 60 + 1 },
    ]
  ) assertEquals(decodeMusicCue(bad), null, JSON.stringify(bad));
});

test("a music cue needs a media key, a 12 digit hash, and a bounded tick", () => {
  const good = {
    type: "music",
    key: "music/A Celtic Tale (2).ogg",
    hash: "0123456789ab",
    startTick: 1200,
  };
  assertEquals(decodeMusicCue(good), {
    key: good.key,
    hash: good.hash,
    startTick: 1200,
  });
  // Extra fields are dropped.
  assertEquals(decodeMusicCue({ ...good, extra: 1 }), {
    key: good.key,
    hash: good.hash,
    startTick: 1200,
  });
  for (
    const bad of [
      null,
      "music",
      { ...good, type: "sounds" },
      { ...good, key: "" },
      { ...good, key: "music/../x.ogg" },
      { ...good, key: ".hidden/x.ogg" },
      { ...good, key: "music//x.ogg" },
      { ...good, key: "music/a?b.ogg" },
      { ...good, key: "a".repeat(513) },
      { ...good, key: 5 },
      { ...good, hash: "0123456789a" },
      { ...good, hash: "0123456789abc" },
      { ...good, hash: "0123456789AB" },
      { ...good, hash: "0123456789zz" },
      { ...good, startTick: -1 },
      { ...good, startTick: 1.5 },
      { ...good, startTick: Number.MAX_SAFE_INTEGER + 1 },
      { ...good, startTick: "5" },
      { ...good, startTick: undefined },
    ]
  ) assertEquals(decodeMusicCue(bad), null);
});

test("authored spawn floor style survives snapshots and rejects unknown or nonplanar styles", () => {
  const packet = snapshot();
  packet.world.planeZ = 1;
  packet.world.players.guest.z = 1;
  packet.world.floorStyle = "spawn-room";
  assertEquals(decodeState(packet)?.world.floorStyle, "spawn-room");
  for (const floorStyle of ["bricks-everywhere", false, 1, {}]) {
    assertEquals(
      decodeState({
        ...packet,
        world: { ...packet.world, floorStyle },
      }),
      null,
    );
  }
  assertEquals(
    decodeState({
      ...packet,
      world: { ...packet.world, planeZ: undefined },
    }),
    null,
  );
  delete packet.world.floorStyle;
  assertEquals(decodeState(packet)?.world.floorStyle, undefined);
});
