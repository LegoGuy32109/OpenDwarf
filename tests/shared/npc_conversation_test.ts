// NPC conversations on the world host: private choices, the reply queue, the
// thinking delay, and who picks the reply line.
import { test } from "bun:test";
import { assert, assertEquals } from "@std/assert";
import {
  BUY_REPLIES,
  createConversations,
  SALE_CHOICE,
  SALE_REPLIES,
  THINK_MAX_MS,
  THINK_MIN_MS,
  thinkingTicks,
} from "../../src/shared/npc-conversation.js";
import {
  addPlayer,
  advanceTicks,
  speechTicks,
  TICK_MS,
} from "../../src/shared/world.js";
import { coinsIn, settleTrade, traderStock } from "../../src/shared/shop.js";
import { roomRecipe } from "../../src/shared/world-recipes.js";
import { createSimulation } from "../../src/shared/simulation.js";
import {
  addStack,
  COIN,
  inventoryOf,
  MAX_STACK_COUNT,
} from "../../src/shared/items.js";
import { createOpenField } from "./fixtures.ts";
import { addTrader } from "./fixtures.ts";

const BUYS = "buys";

function setup(random = () => 0) {
  const world = createOpenField();
  const ulgar = addTrader(world, { x: 5, y: 5, z: 0 });
  const ada = addPlayer(world, "ada", { x: 5, y: 6, z: 0 });
  ada.name = "Ada";
  const bo = addPlayer(world, "bo", { x: 4, y: 6, z: 0 });
  bo.name = "Bo";
  const conversations = createConversations(world, random);
  /** Every line Ulgar spoke, in order, with the tick it began. */
  const heard: { tick: number; endTick: number; text: string }[] = [];
  const pending = new Map<
    string,
    { tick: number; endTick: number; parts: string[] }
  >();
  const completed = new Set<string>();
  const collect = (speakerId: string) => {
    for (const bubble of world.players[speakerId].messages ?? []) {
      if (bubble.group === undefined || bubble.part === undefined) continue;
      const key = `${speakerId}:${bubble.group}`;
      if (completed.has(key)) continue;
      let message = pending.get(key);
      if (!message) {
        message = {
          tick: bubble.start ?? 0,
          endTick: bubble.start ?? 0,
          parts: Array.from({ length: bubble.parts ?? 1 }, () => ""),
        };
        pending.set(key, message);
      }
      message.parts[bubble.part] = bubble.text;
      message.endTick = Math.max(
        message.endTick,
        (bubble.start ?? 0) + speechTicks(bubble.text, speakerId),
      );
      if (message.parts.every((part) => part !== "")) {
        completed.add(key);
        heard.push({
          tick: message.tick,
          endTick: message.endTick,
          text: message.parts.join(""),
        });
      }
    }
  };
  /** Run ticks, logging each tick Ulgar's typing flag and newest spoken line. */
  const run = (ticks: number) => {
    const log: { tick: number; typing: boolean; text: string }[] = [];
    for (let i = 0; i < ticks; i++) {
      advanceTicks(world);
      conversations.step();
      collect(ulgar.id);
      const active = (ulgar.messages ?? []).filter((bubble) =>
        bubble.start !== undefined && bubble.start <= world.tick
      ).at(-1);
      log.push({
        tick: world.tick,
        typing: ulgar.typing,
        text: active?.text ?? "",
      });
    }
    return log;
  };
  return { world, ulgar, ada, bo, conversations, run, heard };
}

test("the host picks the reply line, one of the three authored lines", () => {
  assertEquals(BUY_REPLIES.length, 3);
  for (const [roll, index] of [[0, 0], [0.5, 1], [0.99, 2]]) {
    const { conversations, run, heard } = setup(() => roll);
    assert(conversations.ask("ada", "npc-ulgar", BUYS).ok);
    run(400);
    assertEquals(heard.map((line) => line.text), [
      `Ada, ${BUY_REPLIES[index]}`,
    ]);
  }
});

test("every authored reply reads after the asker's name", () => {
  for (const reply of BUY_REPLIES) {
    assert(/^(I\b|[a-z])/.test(reply), reply);
  }
  const { conversations, run, heard } = setup(() => 0.5);
  conversations.ask("ada", "npc-ulgar", BUYS);
  run(400);
  assertEquals(
    heard[0].text,
    "Ada, anything that glitters out of the rock is ore or gems. Never stone.",
  );
});

test("a confirmed line is spoken by the asker at once", () => {
  const { conversations, world, run, heard } = setup();
  const asked = conversations.ask("ada", "npc-ulgar", BUYS);
  assertEquals(asked, { ok: true });
  assertEquals(world.players.ada.messages?.map((bubble) => bubble.text), [
    "What do you buy?",
  ]);
  assertEquals(conversations.ask("bo", "npc-ulgar", BUYS), { ok: true });
  run(600);
  assertEquals(heard.length, 2);
  assert(
    heard.every((line) => BUY_REPLIES.some((text) => line.text.endsWith(text))),
  );
});

test("a reply waits for the asker's line, thinks, then speaks naming the asker", () => {
  const { conversations, ulgar, ada, run } = setup();
  conversations.ask("ada", "npc-ulgar", BUYS);
  const lineEnd = speechTicks("What do you buy?", "ada");
  const log = run(400);
  const thinking = log.filter((entry) => entry.typing);
  assert(thinking.length > 0);
  // Ulgar does not think while Ada is still speaking.
  assert(thinking[0].tick >= lineEnd);
  const spoke = log.find((entry) => entry.text.startsWith("Ada, "))!;
  assert(spoke.tick >= thinking.at(-1)!.tick);
  assertEquals(ulgar.typing, false);
  assertEquals(ada.typing, false);
});

test("requests are answered one at a time, in order", () => {
  const { conversations, run, heard } = setup();
  assert(conversations.ask("bo", "npc-ulgar", BUYS).ok);
  assert(conversations.ask("ada", "npc-ulgar", BUYS).ok);
  assertEquals(conversations.waiting("npc-ulgar"), ["bo", "ada"]);
  const log = run(900);
  assertEquals(heard.map((line) => line.text.split(",")[0]), ["Bo", "Ada"]);
  const first = log.find((entry) => entry.text.startsWith("Bo, "))!;
  const second = log.find((entry) => entry.text.startsWith("Ada, "))!;
  // Ada's reply starts thinking only after Bo's reply has been spoken.
  const secondThinking = log.filter((entry) =>
    entry.typing && entry.tick > first.tick
  );
  assert(secondThinking[0].tick > first.tick);
  assert(second.tick >= heard[0].endTick);
});

test("a player has one unanswered request per NPC", () => {
  const { conversations, run } = setup();
  assert(conversations.ask("ada", "npc-ulgar", BUYS).ok);
  const again = conversations.ask("ada", "npc-ulgar", BUYS);
  assertEquals(again, { ok: false, reason: "Ulgar still owes you an answer" });
  assertEquals(conversations.waiting("npc-ulgar"), ["ada"]);
  // Another player is not blocked, and Ada may ask again once answered.
  assert(conversations.ask("bo", "npc-ulgar", BUYS).ok);
  run(900);
  assertEquals(conversations.waiting("npc-ulgar"), []);
  assert(conversations.ask("ada", "npc-ulgar", BUYS).ok);
});

test("leaving range stops new requests, and a prepared reply still arrives", () => {
  const { conversations, ada, run, heard } = setup();
  assert(conversations.ask("ada", "npc-ulgar", BUYS).ok);
  ada.x = 12;
  ada.y = 12;
  // Out of range, Ada cannot ask again, but the reply being prepared arrives.
  assertEquals(conversations.ask("ada", "npc-ulgar", "sell").ok, false);
  assert(conversations.ask("bo", "npc-ulgar", BUYS).ok);
  run(900);
  assertEquals(heard.map((line) => line.text.split(",")[0]), ["Ada", "Bo"]);
});

test("only a trader NPC, a known choice, and a real player are accepted", () => {
  const { conversations, world } = setup();
  assertEquals(conversations.ask("nobody", "npc-ulgar", BUYS).ok, false);
  assertEquals(conversations.ask("ada", "ada", BUYS).ok, false);
  assertEquals(conversations.ask("ada", "missing", BUYS).ok, false);
  assertEquals(conversations.ask("ada", "npc-ulgar", "greet").ok, false);
  assertEquals(conversations.ask("ada", {}, BUYS).ok, false);
  assertEquals(conversations.ask("ada", "npc-ulgar", 7).ok, false);
  assertEquals(world.players.ada.messages ?? [], []);
});

test("I have ore to trade is spoken but takes no reply", () => {
  const { conversations, world, run, heard } = setup();
  assertEquals(conversations.ask("ada", "npc-ulgar", "sell"), { ok: true });
  assertEquals(world.players.ada.messages?.[0].text, "I have ore to trade");
  assertEquals(conversations.waiting("npc-ulgar"), []);
  run(300);
  assertEquals(heard, []);
});

test("confirming keeps the thought icon the open menu raised", () => {
  const { conversations, ada } = setup();
  ada.typing = true;
  conversations.ask("ada", "npc-ulgar", BUYS);
  assertEquals(ada.typing, true);
});

test("the thinking delay is one to three seconds and grows with the reply", () => {
  const short = "Ore.";
  const long = BUY_REPLIES[0].repeat(3);
  for (const text of [short, ...BUY_REPLIES, long]) {
    for (const roll of [0, 0.25, 0.5, 0.99, 1]) {
      const ticks = thinkingTicks(text, roll);
      assert(ticks * TICK_MS >= THINK_MIN_MS, `${text} at ${roll}`);
      assert(ticks * TICK_MS <= THINK_MAX_MS + TICK_MS, `${text} at ${roll}`);
    }
  }
  assert(thinkingTicks(long, 0) > thinkingTicks(short, 0));
  assert(thinkingTicks(short, 0.9) > thinkingTicks(short, 0));
});

test("the thinking delay does not choose the reply text", () => {
  // The first roll picks the reply and the second sets the thinking time.
  const timed = (second: number) => {
    const rolls = [0.5, second];
    let at = 0;
    const { conversations, run, heard } = setup(() => rolls[at++] ?? 0);
    conversations.ask("ada", "npc-ulgar", BUYS);
    const log = run(600);
    return {
      text: heard[0].text,
      thinking: log.filter((entry) => entry.typing).length,
    };
  };
  const quick = timed(0);
  const slow = timed(0.99);
  assertEquals(quick.text, slow.text);
  assert(slow.thinking > quick.thinking);
});

test("a talk action runs through the simulation, and the host picks the reply", () => {
  const sim = createSimulation(roomRecipe(undefined, { trader: true }), {
    random: () => 0,
  });
  const ulgar = sim.world.players["npc-ulgar"];
  const joined = sim.join("ada");
  joined.x = ulgar.x;
  joined.y = ulgar.y + 1;
  joined.z = ulgar.z;
  joined.name = "Ada";
  const results: Record<string, unknown>[] = [];
  const talk = (choice: string, npc = "npc-ulgar") =>
    sim.enqueue("ada", { type: "talk", npc, choice }, (r) => results.push(r));
  talk("buys");
  talk("buys");
  talk("buys", "ada");
  sim.advanceTicks(1);
  assertEquals(results.map((result) => result.ok), [true, false, false]);
  const heard: string[] = [];
  const seen = new Set<string>();
  const parts = new Map<string, { texts: string[]; count: number }>();
  for (let i = 0; i < 400; i++) {
    sim.advanceTicks(1);
    for (const bubble of ulgar.messages ?? []) {
      if (bubble.group === undefined || bubble.part === undefined) continue;
      const key = `${bubble.group}:${bubble.part}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const group = `${bubble.group}`;
      let message = parts.get(group);
      if (!message) {
        message = {
          texts: Array.from({ length: bubble.parts ?? 1 }, () => ""),
          count: bubble.parts ?? 1,
        };
        parts.set(group, message);
      }
      message.texts[bubble.part] = bubble.text;
      if (message.texts.every((text) => text !== "")) {
        heard.push(message.texts.join(""));
      }
    }
  }
  assertEquals(heard, [`Ada, ${BUY_REPLIES[0]}`]);
});

const SALE = SALE_CHOICE;
const ROLLS = [[0, 0], [0.5, 1], [0.99, 2]];

/** A player's inventory as plain stacks. */
const stacksOf = (world: ReturnType<typeof setup>["world"], id: string) =>
  inventoryOf(world.players[id]).map(({ kind, count }) => ({ kind, count }));

test("each sale outcome has three authored lines that read after the asker's name", () => {
  for (const [outcome, lines] of Object.entries(SALE_REPLIES)) {
    assertEquals(lines.length, 3, outcome);
    for (const line of lines) {
      const text = line({ name: "coal", count: 3, coins: 3 });
      assert(/^(I\b|[a-z\d])/.test(text), text);
    }
  }
});

test("a per-kind sale sells at once and Ulgar's reply, from its own line set, has the real numbers", () => {
  for (const [roll, index] of ROLLS) {
    const { conversations, world, run, heard } = setup(() => roll);
    addStack(inventoryOf(world.players.ada), "coal", 3);
    addStack(inventoryOf(world.players.ada), "iron ore", 2);
    const asked = conversations.ask("ada", "npc-ulgar", SALE, {
      kind: "coal",
    });
    assertEquals(asked, { ok: true, line: "Sold coal ×3 for 3 coins" });
    // The sale is done before the reply: coal gone, coins paid, iron kept.
    assertEquals(
      stacksOf(world, "ada").filter((s) =>
        s.kind !== "pickaxe" && s.kind !== "stone sword"
      ),
      [
        { kind: "iron ore", count: 2 },
        { kind: COIN, count: 3 },
      ],
    );
    assertEquals(world.players.ada.messages?.[0].text, "Sell all coal");
    run(400);
    const reply = SALE_REPLIES.kind[index]({
      name: "coal",
      count: 3,
      coins: 3,
    });
    assertEquals(heard.map((line) => line.text), [`Ada, ${reply}`]);
    assert(reply.includes("3 coal") && reply.includes("3 coins"), reply);
  }
});

test("an all-ore sale sells every ore kind and Ulgar's reply states the real count and coins", () => {
  for (const [roll, index] of ROLLS) {
    const { conversations, world, run, heard } = setup(() => roll);
    addStack(inventoryOf(world.players.ada), "coal", 3);
    addStack(inventoryOf(world.players.ada), "diamond", 1);
    addStack(inventoryOf(world.players.ada), "stone", 5);
    const asked = conversations.ask("ada", "npc-ulgar", SALE, { all: true });
    assertEquals(asked, { ok: true, line: "Sold 4 ore for 23 coins" });
    assertEquals(stacksOf(world, "ada"), [
      { kind: "pickaxe", count: 1 },
      { kind: "stone sword", count: 1 },
      { kind: "stone", count: 5 },
      { kind: COIN, count: 23 },
    ]);
    assertEquals(world.players.ada.messages?.[0].text, "Sell all ore");
    run(400);
    assertEquals(heard.map((line) => line.text), [
      `Ada, ${SALE_REPLIES.all[index]({ name: "ore", count: 4, coins: 23 })}`,
    ]);
  }
});

test("selling with nothing to sell is spoken and answered, and changes nothing", () => {
  for (const sale of [{ all: true }, { kind: "coal" }]) {
    for (const [roll, index] of ROLLS) {
      const { conversations, world, run, heard } = setup(() => roll);
      addStack(inventoryOf(world.players.ada), "stone", 2);
      const before = stacksOf(world, "ada");
      assertEquals(conversations.ask("ada", "npc-ulgar", SALE, sale), {
        ok: true,
      });
      assertEquals(stacksOf(world, "ada"), before);
      run(400);
      assertEquals(heard.map((line) => line.text), [
        `Ada, ${SALE_REPLIES.nothing[index]({ name: "", count: 0, coins: 0 })}`,
      ]);
    }
  }
});

test("a full coin stack refuses the sale, keeps the ore, and Ulgar says what it owes", () => {
  for (const [roll, index] of ROLLS) {
    const { conversations, world, run, heard } = setup(() => roll);
    addStack(inventoryOf(world.players.ada), COIN, MAX_STACK_COUNT - 1);
    addStack(inventoryOf(world.players.ada), "diamond", 2);
    const before = stacksOf(world, "ada");
    assertEquals(
      conversations.ask("ada", "npc-ulgar", SALE, { kind: "diamond" }),
      { ok: true },
    );
    assertEquals(stacksOf(world, "ada"), before);
    run(400);
    const reply = SALE_REPLIES.full[index]({
      name: "diamond",
      count: 2,
      coins: 40,
    });
    assertEquals(heard.map((line) => line.text), [`Ada, ${reply}`]);
    assert(reply.includes("40 coins"), reply);
  }
});

test("a refused sale request changes nothing and speaks nothing", () => {
  const { conversations, world, ada } = setup();
  addStack(inventoryOf(ada), "coal", 3);
  const before = stacksOf(world, "ada");
  for (
    const sale of [
      undefined,
      null,
      {},
      { kind: "stone" },
      { kind: "coin" },
      {
        kind: "nope",
      },
      { kind: 7 },
      { all: 1 },
      "all",
    ]
  ) {
    assertEquals(conversations.ask("ada", "npc-ulgar", SALE, sale).ok, false);
  }
  // Out of reach, or not a trader.
  assertEquals(conversations.ask("ada", "bo", SALE, { all: true }).ok, false);
  ada.x = 12;
  ada.y = 12;
  assertEquals(
    conversations.ask("ada", "npc-ulgar", SALE, { all: true }),
    { ok: false, reason: "too far to talk" },
  );
  assertEquals(stacksOf(world, "ada"), before);
  assertEquals(ada.messages ?? [], []);
  assertEquals(conversations.waiting("npc-ulgar"), []);
});

test("a sale is a request: one unanswered request per player, and its reply joins the same queue", () => {
  const { conversations, world, run, heard } = setup();
  addStack(inventoryOf(world.players.ada), "coal", 3);
  addStack(inventoryOf(world.players.bo), "lapis", 1);
  assert(conversations.ask("ada", "npc-ulgar", BUYS).ok);
  // Ada's sale waits behind her unanswered question: nothing is sold.
  assertEquals(
    conversations.ask("ada", "npc-ulgar", SALE, { all: true }),
    { ok: false, reason: "Ulgar still owes you an answer" },
  );
  assertEquals(stacksOf(world, "ada").some((s) => s.kind === "coal"), true);
  assert(conversations.ask("bo", "npc-ulgar", SALE, { kind: "lapis" }).ok);
  assertEquals(conversations.waiting("npc-ulgar"), ["ada", "bo"]);
  // A sale is a request too: Bo cannot sell again until answered.
  assertEquals(
    conversations.ask("bo", "npc-ulgar", SALE, { all: true }).ok,
    false,
  );
  run(900);
  assertEquals(heard.map((line) => line.text.split(",")[0]), ["Ada", "Bo"]);
  assertEquals(heard[1].text.includes("1 lapis"), true);
});

test("walking away does not cancel a confirmed sale or its reply", () => {
  const { conversations, world, ada, run, heard } = setup();
  addStack(inventoryOf(ada), "coal", 3);
  assert(conversations.ask("ada", "npc-ulgar", SALE, { all: true }).ok);
  ada.x = 12;
  ada.y = 12;
  run(400);
  assertEquals(stacksOf(world, "ada").at(-1), { kind: COIN, count: 3 });
  assertEquals(heard.length, 1);
});

test("a sale talk action runs through the simulation and returns the seller's line", () => {
  const sim = createSimulation(roomRecipe(undefined, { trader: true }), {
    random: () => 0,
  });
  const ulgar = sim.world.players["npc-ulgar"];
  const joined = sim.join("ada");
  joined.x = ulgar.x;
  joined.y = ulgar.y + 1;
  joined.z = ulgar.z;
  joined.name = "Ada";
  addStack(inventoryOf(joined), "emerald", 2);
  const results: Record<string, unknown>[] = [];
  sim.enqueue(
    "ada",
    { type: "talk", npc: "npc-ulgar", choice: SALE, sale: { kind: "emerald" } },
    (r) => results.push(r),
  );
  sim.advanceTicks(1);
  assertEquals(results, [{ ok: true, line: "Sold emerald ×2 for 30 coins" }]);
});

test("per-kind sale lines count the items in plain words", () => {
  const spoken = (name: string, count: number) =>
    SALE_REPLIES.kind.map((line) => line({ name, count, coins: 20 }));
  assert(spoken("coal", 1).every((text) => text.includes("1 coal")));
  assert(spoken("diamond", 1).every((text) => text.includes("1 diamond")));
  assert(spoken("diamond", 2).every((text) => text.includes("2 diamonds")));
  assert(spoken("iron ore", 3).every((text) => text.includes("3 iron ore")));
  assert(!spoken("coal", 1).some((text) => text.includes("all 1")));
});

test("the same purse serves two customers and rejects an old offer snapshot", () => {
  const { world, ulgar } = setup();
  const ada = world.players.ada;
  const bo = world.players.bo;
  addStack(inventoryOf(ada), "iron ore", 6);
  addStack(inventoryOf(bo), COIN, 6);
  const initial = traderStock(ulgar);
  assertEquals(initial.stacks.slice(), [{ kind: COIN, count: 1000 }]);
  const give = [{ kind: "iron ore", count: 6 }];
  const sale = { npc: ulgar.id, revision: initial.revision, give, take: [] };
  assert(settleTrade(world, ada.id, sale).ok);
  assertEquals(coinsIn(initial.stacks), 982);
  assertEquals(coinsIn(inventoryOf(ada)), 18);
  const buy = {
    npc: ulgar.id,
    revision: traderStock(ulgar).revision,
    give: [{ kind: COIN, count: 3 }],
    take: [{ kind: "iron ore", count: 1 }],
  };
  assert(settleTrade(world, bo.id, buy).ok);
  assertEquals(settleTrade(world, bo.id, buy), {
    ok: false,
    reason: "trader stock changed",
  });
  assertEquals(coinsIn(inventoryOf(bo)), 3);
  assertEquals(coinsIn(initial.stacks), 985);
  assertEquals(
    initial.stacks.find(({ kind }) => kind === "iron ore")?.count,
    5,
  );
});

for (
  const example of [
    { iron: 6, tender: 0, requestedCoins: 0, purse: 20, change: 2, ok: true },
    { iron: 6, tender: 0, requestedCoins: 1, purse: 1, change: 0, ok: true },
    { iron: 6, tender: 0, requestedCoins: 0, purse: 0, change: 0, ok: true },
    { iron: 5, tender: 0, requestedCoins: 0, purse: 20, change: 0, ok: false },
    { iron: 5, tender: 1, requestedCoins: 0, purse: 20, change: 0, ok: true },
  ]
) {
  test(`settlement with ${example.iron} iron, ${example.tender} tendered, and ${example.purse} in the purse`, () => {
    const { world, ulgar } = setup();
    const player = world.players.ada;
    const bag = inventoryOf(player);
    const { stacks } = traderStock(ulgar);
    stacks.splice(0);
    if (example.purse) addStack(stacks, COIN, example.purse);
    addStack(stacks, "gold ore", 2);
    addStack(bag, "iron ore", example.iron);
    if (example.tender) addStack(bag, COIN, example.tender);
    const give = [{ kind: "iron ore", count: example.iron }];
    const take = [{ kind: "gold ore", count: 2 }];
    if (example.tender) give.push({ kind: COIN, count: example.tender });
    if (example.requestedCoins) {
      take.push({ kind: COIN, count: example.requestedCoins });
    }
    const result = settleTrade(world, player.id, {
      npc: ulgar.id,
      revision: traderStock(ulgar).revision,
      give,
      take,
    });
    assertEquals(result.ok, example.ok);
    if (result.ok) {
      assertEquals(result.change, example.change);
      assertEquals(coinsIn(bag), example.requestedCoins + example.change);
      assertEquals(
        coinsIn(stacks),
        example.purse + example.tender - example.requestedCoins -
          example.change,
      );
      assertEquals(bag.find(({ kind }) => kind === "gold ore")?.count, 2);
    } else {
      assertEquals(result.reason, "offer needs more value");
      assertEquals(coinsIn(stacks), example.purse);
      assertEquals(
        bag.find(({ kind }) => kind === "iron ore")?.count,
        example.iron,
      );
    }
  });
}

test("trade checks both final stack limits, duplicates and empty offers before moving items", () => {
  const { world, ulgar } = setup();
  const player = world.players.ada;
  const bag = inventoryOf(player);
  addStack(bag, "iron ore", 2);
  addStack(bag, COIN, MAX_STACK_COUNT);
  const revision = traderStock(ulgar).revision;
  const iron = { kind: "iron ore", count: 1 };
  const request = { npc: ulgar.id, revision, take: [] };
  const before = bag.map((stack) => ({ ...stack }));
  for (const give of [[], [iron, iron], [iron]]) {
    assertEquals(settleTrade(world, player.id, { ...request, give }).ok, false);
    assertEquals(bag, before);
  }
  assertEquals(traderStock(ulgar).revision, revision);
  assertEquals(coinsIn(traderStock(ulgar).stacks), 1000);
});
