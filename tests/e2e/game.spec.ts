import { openWorld, readWorld } from "./world.ts";
import { expect, test } from "./fixtures.ts";
import { evidenceShot } from "./evidence.ts";
import { holdUntil, waitFor, waitTicks } from "./time.ts";
import {
  chatDraft,
  clickUi,
  expectChat,
  hasUi,
  ready,
  say,
  sessionStats,
  stickDirection,
  tapKeys,
  tapUi,
  uiCenter,
  uiRect,
  uiState,
} from "./ui.ts";
test("standard gamepad moves the player and handles buttons", async ({ page }) => {
  await page.addInitScript(() => {
    const pad = {
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
      connected: true,
      id: "Test Switch controller",
      index: 0,
      mapping: "standard",
    };
    Object.defineProperty(navigator, "getGamepads", {
      value: () => [pad],
    });
    (globalThis as unknown as {
      __testPad: typeof pad;
    }).__testPad = pad;
  });
  await openWorld(page, "/?harness=1&gamepad-debug=1");
  await ready(page);
  await expect(page.locator("#live-status")).toContainText(
    "Test Switch controller",
  );
  await page.locator("#world").click();
  await page.evaluate(() => {
    (globalThis as unknown as {
      __testPad: {
        axes: number[];
      };
    }).__testPad
      .axes[0] = 1;
  });
  await expect.poll(() =>
    readWorld(page, (__world) => __world.scene.world.players.self.x)
  ).toBeGreaterThan(7);
  await page.evaluate(() => {
    const pad = (globalThis as unknown as {
      __testPad: {
        axes: number[];
        buttons: {
          pressed: boolean;
        }[];
      };
    }).__testPad;
    pad.axes[0] = 0;
    pad.axes[2] = 1;
    pad.buttons[1].pressed = true;
  });
  await expect.poll(() =>
    readWorld(page, (__world) => {
      const scene = __world.scene;
      return scene.aim.x === 1 && scene.aim.y === 0 &&
        scene.zoomTarget > 1;
    })
  ).toBe(true);
  await page.evaluate(() => {
    const pad = (globalThis as unknown as {
      __testPad: {
        axes: number[];
        buttons: {
          pressed: boolean;
        }[];
      };
    }).__testPad;
    pad.axes[2] = 0;
    pad.buttons[1].pressed = false;
    pad.buttons[5].pressed = true;
  });
  await expect.poll(() => readWorld(page, (__world) => __world.scene.aim))
    .toEqual({ x: 1, y: 0 });
  await expect.poll(() => readWorld(page, (__world) => __world.scene.viewZ))
    .toBe(1);
  await page.evaluate(() => {
    const pad = (globalThis as unknown as {
      __testPad: {
        buttons: {
          pressed: boolean;
        }[];
      };
    }).__testPad;
    pad.buttons[5].pressed = false;
    pad.buttons[1].pressed = true;
  });
  await expect(page.locator("#live-status")).toContainText("Buttons: 1");
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe(
    "BODY",
  );
  await page.evaluate(() => {
    const pad = (globalThis as unknown as {
      __testPad: {
        buttons: {
          pressed: boolean;
        }[];
      };
    }).__testPad;
    pad.buttons[1].pressed = false;
    pad.buttons[0].pressed = true;
  });
  await expect(page.locator("#live-status")).toContainText("Buttons: 0");
  expect(await readWorld(page, (__world) => __world.scene.menu)).toBe(false);
  await page.evaluate(() => {
    const pad = (globalThis as unknown as {
      __testPad: {
        buttons: {
          pressed: boolean;
        }[];
      };
    }).__testPad;
    pad.buttons[0].pressed = false;
    pad.buttons[3].pressed = true;
  });
  await expect.poll(() => readWorld(page, (__world) => __world.scene.menu))
    .toBe(true);
});
test("attached Afterglow layout uses its D-pad and shoulder buttons", async ({ page }) => {
  await page.addInitScript(() => {
    const pad = {
      axes: [0, 0, 0, 0, 0, 0],
      buttons: Array.from({ length: 14 }, () => ({ pressed: false })),
      connected: true,
      id: "Performance Designed Products Afterglow Wireless Deluxe Controller",
      index: 0,
      mapping: "",
    };
    Object.defineProperty(navigator, "getGamepads", {
      value: () => [pad],
    });
    (globalThis as unknown as {
      __testPad: typeof pad;
    }).__testPad = pad;
  });
  await openWorld(page, "/?harness=1&gamepad-debug=1");
  await ready(page);
  await page.locator("#world").click();
  await page.evaluate(() => {
    (globalThis as unknown as {
      __testPad: {
        axes: number[];
      };
    }).__testPad
      .axes[4] = 1;
  });
  await expect.poll(() =>
    readWorld(page, (__world) => __world.scene.world.players.self.x)
  ).toBeGreaterThan(7);
  await page.evaluate(() => {
    const pad = (globalThis as unknown as {
      __testPad: {
        axes: number[];
        buttons: {
          pressed: boolean;
        }[];
      };
    }).__testPad;
    pad.axes[4] = 0;
    pad.buttons[5].pressed = true;
  });
  await expect.poll(() => readWorld(page, (__world) => __world.scene.viewZ))
    .toBe(1);
  await page.evaluate(() => {
    const pad = (globalThis as unknown as {
      __testPad: {
        buttons: {
          pressed: boolean;
        }[];
      };
    }).__testPad;
    pad.buttons[5].pressed = false;
    pad.buttons[1].pressed = true;
  });
  await expect.poll(() =>
    readWorld(page, (__world) => __world.scene.zoomTarget)
  ).toBeGreaterThan(1);
  const zoomedIn = await readWorld(page, (__world) => __world.scene.zoomTarget);
  await page.evaluate(() => {
    const pad = (globalThis as unknown as {
      __testPad: {
        buttons: {
          pressed: boolean;
        }[];
      };
    }).__testPad;
    pad.buttons[1].pressed = false;
    pad.buttons[0].pressed = true;
    pad.buttons[4].pressed = true;
  });
  await expect.poll(() => readWorld(page, (__world) => __world.scene.viewZ))
    .toBe(1);
  await expect.poll(() =>
    readWorld(page, (__world) => __world.scene.zoomTarget)
  ).toBeLessThan(zoomedIn);
});
test("active wireless pad replaces idle USB charging pad", async ({ page }) => {
  await page.addInitScript(() => {
    const usb = {
      axes: [0, 0, 0, 0, 0, 0],
      buttons: Array.from({ length: 14 }, () => ({ pressed: false })),
      connected: true,
      id: "Afterglow Wireless Deluxe Controller (Vendor: 0e6f Product: 0186)",
      index: 0,
      mapping: "",
    };
    const wireless = {
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
      connected: true,
      id: "Wireless controller",
      index: 1,
      mapping: "standard",
    };
    Object.defineProperty(navigator, "getGamepads", {
      value: () => [usb, wireless],
    });
    (globalThis as unknown as {
      __wirelessPad: typeof wireless;
    })
      .__wirelessPad = wireless;
  });
  await openWorld(page, "/?harness=1&gamepad-debug=1");
  await ready(page);
  await page.locator("#world").click();
  await page.evaluate(() => {
    (globalThis as unknown as {
      __wirelessPad: {
        axes: number[];
      };
    })
      .__wirelessPad.axes[0] = 1;
  });
  await expect.poll(() =>
    readWorld(page, (__world) => __world.scene.world.players.self.x)
  ).toBeGreaterThan(7);
  await expect(page.locator("#live-status")).toContainText(
    "Wireless controller",
  );
});
test("Escape closes the chat bar without opening the game menu", async ({ page }) => {
  await openWorld(page, "/?harness=1");
  await ready(page);
  await page.keyboard.press("t");
  await expectChat(page, true);
  await page.keyboard.type("draft");
  await expect.poll(() => chatDraft(page)).toBe("draft");
  await page.keyboard.press("Escape");
  const ui = await readWorld(page, (__world) => {
    const scene = __world.scene;
    return {
      menu: scene.menu,
      chatOpen: scene.chatOpen,
      chatDraft: scene.chatDraft,
    };
  });
  expect(ui).toEqual({ menu: false, chatOpen: false, chatDraft: "" });
});
test("F3 toggles live host diagnostics", async ({ page }) => {
  await openWorld(page, "/?harness=1");
  await ready(page);
  await page.keyboard.press("F3");
  await expect.poll(() => hasUi(page, "panel:diagnostics")).toBe(true);
  await expect.poll(async () => (await uiState(page)).diagnostics).toContain(
    "Join failures",
  );
  await page.keyboard.press("F3");
  await expect.poll(() => hasUi(page, "panel:diagnostics")).toBe(false);
});
test("local world renders, moves, names and chats", async ({ page }) => {
  await openWorld(page, "/?harness=1");
  await ready(page);
  const before = await readWorld(
    page,
    (__world) => __world.scene.world.players.self.x,
  );
  await page.keyboard.down("d");
  await expect.poll(() =>
    readWorld(page, (__world) => __world.scene.world.players.self.x)
  ).toBeGreaterThan(before);
  await page.keyboard.up("d");
  await say(page, "/nick Josh Hale");
  await expect.poll(() =>
    readWorld(page, (__world) => __world.scene.world.players.self.name)
  ).toBe("Josh Hale");
  await page.keyboard.press("t");
  await page.keyboard.type("hello");
  await expect.poll(() =>
    readWorld(page, (__world) => __world.scene.world.players.self.typing)
  ).toBe(true);
  await page.keyboard.press("Enter");
  await expect.poll(() =>
    readWorld(page, (__world) => __world.scene.world.players.self.message)
  ).toBe("hello");
  await page.keyboard.press("Escape");
  await expect(page).toHaveScreenshot("desktop-menu.png", {
    maxDiffPixelRatio: 0.02,
  });
  await clickUi(page, "btn:settings");
  await expect.poll(() => readWorld(page, (__world) => __world.scene.menuPage))
    .toBe("settings");
  await clickUi(page, "btn:scale-up");
  await expect.poll(() => readWorld(page, (__world) => __world.scene.uiScale))
    .toBe(1.25);
});
test("phone controls fit safe area and move", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await openWorld(page, "/?harness=1");
  await ready(page);
  await uiRect(page, "stick:move");
  await expect(page).toHaveScreenshot("phone-world.png", {
    maxDiffPixelRatio: 0.02,
  });
  const rect = await uiRect(page, "stick:move");
  const box = { x: rect.x, y: rect.y, width: rect.w, height: rect.h };
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await expect.poll(() => stickDirection(page, "move")).toBe("center");
  await page.mouse.move(box!.x + box!.width / 2 + 10, box!.y + box!.height / 2);
  await expect.poll(() => stickDirection(page, "move")).toBe("center");
  await page.mouse.move(
    box!.x + box!.width / 2 + 35,
    box!.y + box!.height / 2 - 35,
  );
  await expect.poll(() => stickDirection(page, "move")).toBe("1,-1");
  await page.mouse.move(box!.x + box!.width * 0.8, box!.y + box!.height / 2);
  await expect.poll(() => stickDirection(page, "move")).toBe("1,0");
  await expect.poll(() =>
    readWorld(page, (__world) => __world.scene.world.players.self.x)
  ).toBeGreaterThan(7);
  await page.mouse.up();
  await expect.poll(() => stickDirection(page, "move")).toBe("center");
  await clickUi(page, "btn:chat");
  await expectChat(page, true);
  await tapKeys(page, "hello phone");
  // The game draws its own keyboard, so nothing takes focus and no system keyboard opens.
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe(
    "BODY",
  );
  await expect.poll(() =>
    readWorld(page, (__world) => __world.scene.world.players.self.typing)
  ).toBe(true);
  for (let i = 0; i < "hello phone".length; i++) {
    await tapUi(page, "key:backspace");
  }
  await expect.poll(() =>
    readWorld(page, (__world) => __world.scene.world.players.self.typing)
  ).toBe(false);
  await tapUi(page, "key:close");
  const landscape = await context.newPage();
  await landscape.setViewportSize({ width: 844, height: 390 });
  await openWorld(landscape, "/?harness=1");
  await ready(landscape);
  for (const id of ["stick:move", "btn:interact"]) {
    const rect = await uiRect(landscape, id);
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.y + rect.h).toBeLessThanOrEqual(390);
  }
  await expect(landscape).toHaveScreenshot("phone-landscape.png", {
    maxDiffPixelRatio: 0.02,
  });
  await context.close();
});
test("view commands preserve the plane and held zoom works", async ({ page }) => {
  await openWorld(page, "/?harness=1&seed=snapshot");
  await ready(page);
  const scene = () => readWorld(page, (__world) => __world.scene);
  await say(page, "/master");
  await expect.poll(async () => (await scene()).viewMode).toBe("master");
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press("e");
  }
  await expect.poll(async () => (await scene()).viewZ).toBe(1);
  await readWorld(page, (__world) => {
    __world.scene.camera.y = 750;
  });
  await expect(page).toHaveScreenshot("master-planar.png", {
    maxDiffPixelRatio: 0.02,
  });
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press("v");
  }
  await expect.poll(async () => (await scene()).viewZ).toBe(1);
  const before = (await scene()).zoom;
  await page.keyboard.down("o");
  await expect.poll(async () => (await scene()).zoomTarget).toBeGreaterThan(
    before + 0.1,
  );
  await page.keyboard.up("o");
  const after = await scene();
  expect(after.zoom).toBeGreaterThan(before);
  expect(after.zoom).toBeLessThan(after.zoomTarget);
  await say(page, "/entity");
  await expect.poll(async () => (await scene()).viewMode).toBe("entity");
});
test("movement-facing persists and idle IJKL does not pan the entity camera", async ({ page }) => {
  await openWorld(page, "/?harness=1");
  await ready(page);
  await expect.poll(() => readWorld(page, (w) => w.scene.aim)).toEqual({
    x: 0,
    y: 1,
  });
  const before = await readWorld(page, (w) => ({ ...w.scene.camera }));
  await page.keyboard.down("i");
  await page.keyboard.down("l");
  await waitTicks(page, 4);
  expect(await readWorld(page, (w) => ({ ...w.scene.aim }))).toEqual({
    x: 0,
    y: 1,
  });
  expect(await readWorld(page, (w) => ({ ...w.scene.camera }))).toEqual(before);
  await page.keyboard.up("l");
  await page.keyboard.up("i");
  await page.keyboard.down("a");
  await waitTicks(page, 2);
  await page.keyboard.up("a");
  await waitTicks(page, 2);
  expect(await readWorld(page, (w) => ({ ...w.scene.aim }))).toEqual({
    x: -1,
    y: 0,
  });
});
test("E opens inventory and Ctrl+R keeps browser refresh available", async ({ page }) => {
  await openWorld(page, "/?harness=1");
  await ready(page);
  await page.keyboard.press("r");
  expect(await hasUi(page, "panel:bag")).toBe(false);
  await page.keyboard.press("e");
  expect(await hasUi(page, "panel:bag")).toBe(true);
  await expect.poll(() => readWorld(page, (__world) => __world.scene.viewZ))
    .toBe(1);
  await page.evaluate(() => {
    document.addEventListener("keydown", (event) => {
      if (event.code === "KeyR" && event.ctrlKey) {
        (globalThis as unknown as {
          __ctrlRPrevented: boolean;
        })
          .__ctrlRPrevented = event.defaultPrevented;
      }
    });
  });
  await page.keyboard.press("Control+r");
  expect(
    await page.evaluate(() =>
      (globalThis as unknown as {
        __ctrlRPrevented: boolean;
      }).__ctrlRPrevented
    ),
  ).toBe(false);
  await expect.poll(() => readWorld(page, (__world) => __world.scene.viewZ))
    .toBe(1);
});
test("two fingers pan and pinch, and a two-finger double tap recenters", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await openWorld(page, "/?harness=1");
  await ready(page);
  const zoom = () =>
    readWorld(page, (w) => ({
      current: w.scene.zoom,
      target: w.scene.zoomTarget,
      label: w.ui.layout().byId.get("text:zoom")?.text,
    }));
  expect(await zoom()).toMatchObject({ current: 0.8, target: 0.8 });
  const offset = () =>
    readWorld(page, (w) => {
      const { scene } = w;
      const p = scene.world.players[scene.localId];
      return scene.camera.y - (p.y + 0.5) * 64;
    });
  const cdp = await context.newCDPSession(page);
  const touch = (
    type: "touchStart" | "touchMove" | "touchEnd",
    points: { x: number; y: number; id: number }[],
    timestamp?: number,
  ) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points,
      timestamp,
    });

  await touch("touchStart", [{ x: 140, y: 300, id: 1 }, {
    x: 240,
    y: 300,
    id: 2,
  }]);
  await touch("touchMove", [{ x: 140, y: 400, id: 1 }, {
    x: 240,
    y: 400,
    id: 2,
  }]);
  await waitFor(page, async () => await offset() < -60, {
    message: "touch panning",
  });
  expect((await zoom()).label).toContain("ZOOM 1.00");
  await evidenceShot(page, "camera-touch-panned");
  await expect.poll(() => readWorld(page, (__world) => __world.scene.viewZ))
    .toBe(1);
  await touch("touchEnd", []);
  await expect.poll(() =>
    readWorld(page, (__world) => __world.scene.touchGesture)
  ).toBe(false);
  const y = () =>
    readWorld(page, (w) => w.scene.world.players[w.scene.localId].y);
  const beforeWalk = await y();
  const pannedBy = await offset();
  const stick = await uiCenter(page, "stick:move");
  await touch("touchStart", [{ ...stick, id: 7 }]);
  await touch("touchMove", [{ x: stick.x, y: stick.y + 42, id: 7 }]);
  await waitFor(page, async () => (await y()) > beforeWalk + 0.4, {
    message: "joystick movement after pan",
  });
  await touch("touchEnd", []);
  await waitTicks(page, 5);
  expect(await offset()).toBeCloseTo(pannedBy, -1);
  await touch("touchStart", [{ x: 40, y: 300, id: 3 }, {
    x: 350,
    y: 300,
    id: 4,
  }]);
  await touch("touchMove", [{ x: 190, y: 300, id: 3 }, {
    x: 200,
    y: 300,
    id: 4,
  }]);
  await waitFor(
    page,
    async () => (await zoom()).label?.endsWith("0.25") === true,
  );
  expect((await zoom()).target).toBe(0.2);
  await touch("touchEnd", []);
  await touch("touchStart", [{ x: 190, y: 300, id: 8 }, {
    x: 200,
    y: 300,
    id: 9,
  }]);
  await touch("touchMove", [{ x: 40, y: 300, id: 8 }, {
    x: 350,
    y: 300,
    id: 9,
  }]);
  await waitFor(
    page,
    async () => (await zoom()).label?.endsWith("2.00") === true,
  );
  expect((await zoom()).target).toBe(1.6);
  await touch("touchEnd", []);
  // CDP uses epoch seconds. The gesture only compares differences.
  const tapAt = 1_900_000_000;
  for (let i = 0; i < 2; i++) {
    await touch("touchStart", [{ x: 140, y: 300, id: 5 }, {
      x: 240,
      y: 300,
      id: 6,
    }], tapAt + i * 0.14);
    await touch("touchEnd", [], tapAt + i * 0.14 + 0.045);
  }
  await waitFor(page, async () => {
    const { current, target } = await zoom();
    return target === 0.8 && current > 0.85 && current < 1.58;
  }, { message: "two-finger zoom animation" });
  await waitFor(page, async () => Math.abs(await offset()) < 1, {
    message: "two-finger recenter",
  });
  await waitFor(page, async () => (await zoom()).current === 0.8);
  await context.close();
});

test("H pans relative to the moving character and H again eases back", async ({ page }) => {
  await openWorld(page, "/?harness=1&world=32");
  await ready(page);
  const camera = () =>
    readWorld(page, (w) => {
      const { scene } = w;
      const player = scene.world.players[scene.localId];
      return {
        player: player.x,
        offset: scene.camera.x - (player.x + 0.5) * 64,
        zoom: scene.zoom,
        target: scene.zoomTarget,
      };
    });
  await page.keyboard.press("h");
  await holdUntil(page, "l", async () => (await camera()).offset > 105);
  const panned = await camera();
  await holdUntil(
    page,
    "d",
    async () => (await camera()).player > panned.player + 0.5,
  );
  await waitTicks(page, 5);
  expect((await camera()).offset).toBeCloseTo(panned.offset, -1);
  await holdUntil(page, "o", async () => (await camera()).zoom > 1.5);
  await evidenceShot(page, "camera-keyboard-offset");
  await page.keyboard.press("h");
  expect((await camera()).offset).toBeGreaterThan(4);
  await waitFor(page, async () => {
    const view = await camera();
    return view.target === 1 && view.zoom > 1.03;
  }, { message: "keyboard zoom animation" });
  await waitFor(page, async () => Math.abs((await camera()).offset) < 1);
  await waitFor(page, async () => (await camera()).zoom === 1);
});
test("joining player connects over WebRTC and moves in the host world", {
  tag: "@smoke",
}, async ({ page: visitor, browser }) => {
  const admin = await browser.newPage();
  await openWorld(visitor, "/?harness=1");
  await ready(visitor);
  const session = await readWorld(
    visitor,
    (__world) => __world.scene.sessionId,
  );
  await openWorld(admin, "/host?harness=1");
  await ready(admin);
  await expect.poll(() => hasUi(admin, `btn:session:${session}`)).toBe(true);
  await clickUi(admin, `btn:session:${session}`);
  await expect.poll(() => readWorld(admin, (__world) => __world.scene.localId))
    .toMatch(/^peer-/);
  const guestId = await readWorld(admin, (__world) => __world.scene.localId);
  await expect.poll(() =>
    readWorld(visitor, (__world) => Object.keys(__world.scene.world.players))
  ).toContain(guestId);
  await expect.poll(() => sessionStats(admin)).toMatch(/RTT median \d+ ms/);
  await expect.poll(() => sessionStats(admin)).toMatch(
    /route (host|srflx|relay)\/(host|srflx|relay)/,
  );
  await holdUntil(
    admin,
    "d",
    async () =>
      await readWorld(
        visitor,
        (__world, id) => __world.scene.world.players[id]?.x ?? -1,
        guestId,
      ) > 8,
  );
  // Close a tab while its browser context can still deliver the host's goodbye.
  await visitor.close({ runBeforeUnload: true });
  await expect.poll(() => readWorld(admin, (__world) => __world.scene.status))
    .toBe("Visitor left. World ended.");
  await admin.close();
});
