import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { evidenceShot } from "./evidence.ts";
import { holdUntil, waitFor, waitTicks } from "./time.ts";
import { hasUi, ready, selectedSlot, shopRow } from "./ui.ts";
import { openWorld, placePlayer, readWorld } from "./world.ts";

const idOf = (page: Page) => readWorld(page, (w) => w.scene.localId);
const inventory = (page: Page) => readWorld(page, (w) => w.scene.inventory);
const count = async (page: Page, kind: string) =>
  (await inventory(page)).find((stack) => stack.kind === kind)?.count ?? 0;
const moveTo = (page: Page, key: string, axis: "x" | "y", value: number) =>
  holdUntil(
    page,
    key,
    () =>
      readWorld(
        page,
        (w, { axis, value }) =>
          Math.round(w.scene.world.players[w.scene.localId][axis]) === value,
        {
          axis,
          value,
        },
      ),
  );
const tools = [{ kind: "pickaxe", count: 1 }, {
  kind: "stone sword",
  count: 1,
}];

async function addGuest(browser: Browser, host: Page, record = false) {
  const page = await browser.newPage({
    recordVideo: record && process.env.EVIDENCE
      ? { dir: test.info().outputPath("players") }
      : undefined,
  });
  const session = await readWorld(host, (w) => w.scene.sessionId);
  await openWorld(page, `/join/${session}?harness=1&layout=room`);
  await ready(page);
  await waitFor(page, async () => /^peer-/.test(await idOf(page)), {
    maxTicks: 400,
    message: "guest connected to the session",
  });
  return page;
}

async function trade(page: Page, ...aim: string[]) {
  await page.bringToFront();
  await waitFor(
    page,
    () => readWorld(page, (w) => Boolean(w.scene.world.players["npc-ulgar"])),
    { maxTicks: 400, message: "Ulgar visible to the guest" },
  );
  for (const key of aim) await page.keyboard.down(key);
  await page.keyboard.press("Space");
  for (const key of aim) await page.keyboard.up(key);
  await expect.poll(() => hasUi(page, "row:talk:sell")).toBe(true);
  await page.keyboard.press("Space");
  await expect.poll(() => hasUi(page, "btn:trade-offer")).toBe(true);
}

test("a guest drops one unit at a time, takes coal and chest ore, then trades against a shared purse", async ({ page: host, browser }) => {
  await openWorld(host, "/?harness=1&layout=room", { trader: true });
  await ready(host);
  const guest = await addGuest(browser, host, true);
  const observer = await addGuest(browser, host);
  try {
    const guestId = await idOf(guest);
    const observerId = await idOf(observer);
    const pile = { x: 16, y: 14, z: 1 };
    await readWorld(host, (w, { guestId, observerId, pile }) =>
      w.edit({
        players: [
          {
            id: guestId,
            at: pile,
            inventory: [
              { kind: "iron ore", count: 2 },
              { kind: "coal", count: 1 },
              { kind: "gold ore", count: 9999 },
            ],
          },
          {
            id: observerId,
            at: { x: 15, y: 13, z: 1 },
            inventory: [{ kind: "coin", count: 3 }],
          },
        ],
        chests: [{
          at: { x: 17, y: 15, z: 1 },
          stacks: [{ kind: "iron ore", count: 12 }],
        }],
      }), { guestId, observerId, pile });
    await expect.poll(() => count(guest, "gold ore")).toBe(9999);
    await guest.keyboard.press("e");
    await expect.poll(() => selectedSlot(guest)).toBe("pickaxe");
    await evidenceShot(guest, "bag-guest-four-digit-count");
    await guest.keyboard.press("l");
    await guest.keyboard.press("l");
    await expect.poll(() => selectedSlot(guest)).toBe("iron ore");
    await guest.keyboard.press("x");
    await expect.poll(() => count(guest, "iron ore")).toBe(1);
    await guest.keyboard.press("x");
    await expect.poll(() => count(guest, "iron ore")).toBe(0);
    await expect.poll(() => selectedSlot(guest)).toBe("coal");
    await guest.keyboard.press("x");
    await expect.poll(() => count(guest, "coal")).toBe(0);
    await waitTicks(guest, 3);
    const drops = () =>
      readWorld(
        observer,
        (w, pile) =>
          w.scene.items.find(({ x, y, z }) =>
            x === pile.x && y === pile.y && z === pile.z
          )?.stacks,
        pile,
      );
    await expect.poll(drops).toEqual([{ kind: "iron ore", count: 2 }, {
      kind: "coal",
      count: 1,
    }]);
    await guest.keyboard.press("q");
    await moveTo(guest, "d", "x", 17);
    await guest.keyboard.down("j");
    await waitFor(
      guest,
      () => readWorld(guest, (w) => Boolean(w.scene.tileAimMarker)),
    );
    await evidenceShot(guest, "drop-square-target");
    await waitTicks(guest, 20);
    await evidenceShot(guest, "drop-cycle-next-kind");
    await guest.keyboard.press("Space");
    await guest.keyboard.up("j");
    await expect.poll(() => hasUi(guest, "take:coal")).toBe(true);
    await guest.keyboard.press("l");
    await evidenceShot(guest, "drop-pickup-coal");
    await guest.keyboard.press("Space");
    await expect.poll(() => count(guest, "coal")).toBe(1);
    await expect.poll(drops).toEqual([{ kind: "iron ore", count: 2 }]);
    await guest.keyboard.press("q");
    await guest.keyboard.down("k");
    await guest.keyboard.press("Space");
    await guest.keyboard.up("k");
    await expect.poll(() => hasUi(guest, "take:iron ore")).toBe(true);
    await evidenceShot(guest, "chest-before-take");
    await guest.keyboard.press("Space");
    await expect.poll(() => count(guest, "iron ore")).toBe(12);
    await expect.poll(() =>
      readWorld(guest, (w) => w.ui.layout().byId.get("text:pickup-name")?.text)
    ).toBe("Empty");
    await guest.keyboard.press("q");
    await moveTo(guest, "w", "y", 13);
    await trade(guest, "i", "j");
    await trade(observer, "i", "l");
    for (let n = 0; n < 3; n++) await guest.keyboard.press("k");
    await expect.poll(async () =>
      (await shopRow(guest, "0:iron ore"))?.selected
    ).toBe(true);
    await guest.keyboard.press("Space");
    await guest.keyboard.press("Shift+l");
    await guest.keyboard.press("l");
    await expect.poll(async () => (await shopRow(guest, "0:iron ore"))?.count)
      .toBe("6/12");
    await guest.keyboard.press("Space");
    await evidenceShot(guest, "trade-two-columns");
    for (const key of ["i", "i", "i", "i", "Space"]) {
      await guest.keyboard.press(key);
    }
    await expect.poll(() => count(guest, "coin")).toBe(18);
    await expect.poll(async () => (await shopRow(observer, "1:coin"))?.count)
      .toBe("0/982");
    await expect.poll(async () =>
      (await shopRow(observer, "1:iron ore"))?.count
    ).toBe("0/6");
    for (
      const key of [
        "Shift+Space",
        "l",
        "k",
        "Space",
        "l",
        "Space",
        "i",
        "i",
        "Space",
      ]
    ) {
      await observer.keyboard.press(key);
    }
    await expect.poll(() => count(observer, "iron ore")).toBe(1);
    await expect.poll(async () => (await shopRow(guest, "1:coin"))?.count).toBe(
      "0/985",
    );
    await expect.poll(async () => (await shopRow(guest, "1:iron ore"))?.count)
      .toBe("0/5");

    await guest.close();
    const late = await addGuest(browser, host);
    try {
      const lateId = await idOf(late);
      await placePlayer(host, 16, 13, 1, lateId);
      await waitTicks(late, 4);
      await trade(late, "i");
      await expect.poll(async () => (await shopRow(late, "1:coin"))?.count)
        .toBe("0/985");
      await expect.poll(async () => (await shopRow(late, "1:iron ore"))?.count)
        .toBe("0/5");
    } finally {
      await late.close();
    }
  } finally {
    await Promise.all([guest.close(), observer.close()]);
  }
});

test("a guest death leaves one sideways corpse and two guests can take the final stack only once", async ({ page: host, browser }) => {
  await openWorld(host, "/?harness=1&layout=room&combat=1");
  await ready(host);
  const victim = await addGuest(browser, host);
  const left = await addGuest(browser, host, true);
  const right = await addGuest(browser, host);
  try {
    const [hostId, victimId, leftId, rightId] = await Promise.all(
      [host, victim, left, right].map(idOf),
    );
    await readWorld(
      host,
      (w, { hostId, victimId, leftId, rightId }) =>
        w.edit({
          players: [
            {
              id: hostId,
              at: { x: 15.2, y: 15, z: 1 },
              facing: { x: 1, y: 0 },
            },
            {
              id: victimId,
              at: { x: 16, y: 15, z: 1 },
              health: 1,
              inventory: [
                { kind: "coin", count: 17 },
                { kind: "coal", count: 6 },
              ],
            },
            { id: leftId, at: { x: 16, y: 14, z: 1 }, facing: { x: 0, y: 1 } },
            {
              id: rightId,
              at: { x: 17, y: 15, z: 1 },
              facing: { x: -1, y: 0 },
            },
          ],
        }),
      { hostId, victimId, leftId, rightId },
    );
    await host.keyboard.press("1");
    await expect.poll(() =>
      readWorld(host, (w) => w.scene.world.players[w.scene.localId].held)
    ).toBe("stone sword");
    await host.keyboard.press("Space");
    const corpse = (page: Page) =>
      readWorld(
        page,
        (w) => w.scene.containers.filter(({ type }) => type === "corpse"),
      );
    await expect.poll(async () => (await corpse(host)).length).toBe(1);
    await expect.poll(async () => (await corpse(left)).length).toBe(1);
    await evidenceShot(host, "sideways-corpse");
    await expect.poll(() => inventory(victim)).toEqual(tools);
    await victim.close();
    await Promise.all([
      left.keyboard.press("Space"),
      right.keyboard.press("Space"),
    ]);
    await expect.poll(() => hasUi(left, "take:coin")).toBe(true);
    await expect.poll(() => hasUi(right, "take:coin")).toBe(true);
    await left.keyboard.press("l");
    await left.keyboard.press("l");
    await right.keyboard.press("l");
    await right.keyboard.press("l");
    await evidenceShot(left, "corpse-coins-selected");
    await Promise.all([
      left.keyboard.press("Space"),
      right.keyboard.press("Space"),
    ]);
    await expect.poll(async () =>
      [await count(left, "coin"), await count(right, "coin")].sort((a, b) =>
        a - b
      )
    ).toEqual([0, 17]);
    await expect.poll(async () => (await corpse(right))[0]?.stacks?.length)
      .toBe(3);
    for (const kind of ["pickaxe", "stone sword", "coal"]) {
      const take = await readWorld(
        left,
        (w, kind) => w.ui.layout().byId.get(`take:${kind}`)?.rect,
        kind,
      );
      if (!take) throw new Error(`Missing ${kind}`);
      if (kind === "coal") {
        await Promise.all([
          left.keyboard.press("Space"),
          right.keyboard.press("Space"),
        ]);
      } else {
        await left.mouse.click(take.x + take.w / 2, take.y + take.h / 2);
        await left.keyboard.press("Space");
        await expect.poll(() => hasUi(left, `take:${kind}`)).toBe(false);
      }
    }
    await expect.poll(async () =>
      [await count(left, "coal"), await count(right, "coal")].sort((a, b) =>
        a - b
      )
    ).toEqual([0, 6]);
    for (const viewer of [host, left, right]) {
      await expect.poll(() => corpse(viewer)).toEqual([]);
      await expect.poll(() => hasUi(viewer, "panel:pickup")).toBe(false);
    }
    await evidenceShot(left, "corpse-after-loot");
  } finally {
    await Promise.all([victim.close(), left.close(), right.close()]);
  }
});
