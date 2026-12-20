# Controls and UI

## Input

The code is hidden at the start of a world. Use the QR button on the host to
show it in the top right corner. On the host, F3 toggles a small FPS, payload
upload, queue, and join-failure panel. It starts with a `Build <sha7> (<label>)`
line from `build.js` (`Build local` for the working tree).

Q does what Escape does: it goes back one menu level (see
[Menu navigation](#menu-navigation)). While chat is open, Q types a "q". The
menu's root page shows the same build line in small text at the bottom.

In entity view, WASD or the left movement stick sets the retained facing octant.
Releasing movement stops walking and keeps that target. Facing starts south.
IJKL and the gamepad right stick select temporary directional aim only while an
eligible item action is armed. In master view they pan in the world plane.
In entity view, H enables free camera and IJKL pans relative to the moving
player. H again eases back to the player and to 1.00 zoom. Holding U/O smoothly
zooms out or in. The mouse wheel and a touch pinch also zoom.

Place two fingers together anywhere during play. Move them together to pan,
or spread and pinch to zoom. On touch screens the starting view is wider and
the HUD calls that view 1.00. The zoom range is 0.25 to 2.00 times the starting
scale on each device. Double-tap with two fingers to ease back to the player
and to 1.00 zoom. The panned view keeps its offset as the player
moves. To sprint and steer together, establish the sprint hold or joystick
touch first, then add the other finger.

Space, ZR (button 7), or the action button starts a press. Explicit NPC, pickup,
and panel interactions consume one press. Holding the control never repeats a
pickup or a panel confirmation. E, Y (button 2), or the item tile opens the
inventory. Movement keys are in [movement](movement.md); chat keys are in
[chat](chat.md).

With the pickaxe equipped, steering into a mineable tile starts mining when
the player's footprint reaches it. Release movement or steer away to stop.
Holding the action control starts mining the facing tile. Drag on touch or
use IJKL or the right stick to retarget while holding. The square marks
non-mineable targets while aiming on touch or before pressing Space. The
client renews mining every four world ticks. The host checks reach, sight,
and the target.

Coins support directional throws. Hold Space or ZR and select a
direction with IJKL or the right stick. On touch, drag in the action zone. The
yellow arrow shows the aim. Release to throw or return to neutral to cancel.
A tap uses the normal interaction rules. Equipped stone uses the same aiming
controls to [place a block](placing.md).

Touch action drags use the vector from the press origin and a 16 CSS pixel dead
zone. A drag can leave the button. The movement and action pointers coexist.
Pointer cancellation, focus loss, a hidden
tab, menu or chat opening, held-item changes, and controller or network
disconnects cancel an armed action without executing release. A fresh press is
required. Reconnected or replacement controllers must first report ZR released
before another action can arm.

The browser fullscreen button uses the API when available. On Safari, adding the
page to the Home Screen can hide browser controls. Pinch zoom remains a world
gesture; pointers starting on controls do not join it.

With a gamepad connected to the device, press a button while the page is
focused. The left stick or D-pad moves, and the right stick selects
eligible-item aim while ZR is held or pans in master view. In the world, ZR (7)
arms the action, ZL (6) toggles sprint, A (1) zooms in while held, B (0) zooms
out while held, Y (2) opens the bag, and X (3) opens the menu (the names are the
Nintendo Switch labels on the browser's standard indices). With a menu open, the
controls change as [Menu navigation](#menu-navigation) lists. In a menu a stick
steps once when it leaves center; a new direction steps only 200 ms after the
last step, so a sweep across a diagonal does not step twice; a held direction
repeats after 400 ms, then every 200 ms (`src/client/stick-step.js`, shared by
the menus). The D-pad and IJKL keep their own timing in the bag, the pickup
grid, and the shop. The browser can report a standard layout or the raw layout
of the Afterglow Wireless Deluxe Controller. The Afterglow Wireless Deluxe
Controller's USB connection charges it but does not send input. Pair that model
over Bluetooth to play.

## Menu navigation

Settings, the inventory panel, the pickup grid, and the trader conversation
share one navigation model (`src/client/menu-nav.js`, applied in `panels.js` and
`input.js`).

| Action             | Keyboard  | Controller         | Touch                  |
| ------------------ | --------- | ------------------ | ---------------------- |
| Move the selection | IJKL      | D-pad, right stick | tap a row or square    |
| Confirm            | Space     | ZR                 | interact button, a tap |
| Back one level     | Q, Escape | B                  | Back button            |
| Open the menu      | Escape, Q | X                  | ESC button             |
| Open the bag       | R         | Y                  | item tile              |

- In Settings, I and K select a row and J and L change its value. Confirm acts
  on the Back row only; value rows change with J and L.
- Back goes up one level. Settings goes back to the Escape menu with its row
  still selected, and every outermost menu (the Escape menu, the bag, the pickup
  grid, the trader conversation) goes back to the world. Trade goes back to the
  conversation. Back from a container returns to the source list while the
  tile holds at least two sources. With no menu open, Q or
  Escape closes the hearing log, and otherwise opens the Escape menu.
- X and Y keep their world meanings, and each replaces the open menu or panel: X
  shows the Escape menu, and Y shows the bag. A second press of the same button
  closes it.
- Scrolling keeps the selected row visible.
- A newly opened menu needs a fresh confirm press. While Space, ZR, or the
  interact button that opened it is still held, confirm does nothing.
- WASD and the left stick keep moving the player while a menu is open, and the
  D-pad moves the player only with no menu open. Menu input never also aims,
  mines, or pans the camera. A and B do not zoom with a menu open, and a B that
  went back does not zoom out when the menu closes.
- Chat text entry keeps its typing controls.

On a touch screen a Back button shows at the top left while any menu is open and
goes back one level. It sits above the Escape menu's scrim.

The in-game keyboard has QWERTY letters, shift, a page of numbers and symbols,
space, backspace, send, and close.

## The Escape menu and bitmap font

The engine page gives the demo the VGA bitmap font and the Escape menu
structure: Open Dwarf, Resume, Settings, Leave Game, and UI Scale.

## The update notice

A world host whose page was served as `main` reads `/api/v1/status` every 2
minutes, and once when the tab becomes visible again
(`src/client/update-check.js`). When `main.commit` differs from the host's own
commit, the UI layer shows "A newer version is available. Reload to update;
guests will rejoin." under the status line. A tap or click on it reloads the
page. Guests never check, because they follow the host's build, and a branch or
commit preview never checks. A failed request is ignored.

## The UI layer

The WebGL canvas draws the touch controls, chat line and keyboard, hearing log,
inventory and shop panels, host tools and join QR code, diagnostics, status,
loading screen, menu, and the `/host` world list. A hidden live region repeats
the status for screen readers. When a guest's world has ended or the server
confirms that the link points to a missing world, a native dialog explains what
happened. Its **Start my own world** button opens a fresh game on the same
build and supports touch, mouse, and keyboard activation. The admin
dashboard at `/admin` stays HTML because it is a shell page, not the game (see
[admin dashboard](admin-dashboard.md)).

Three client modules make the layer, and `render.js` keeps the one draw path:

- `src/client/ui.js` is pure. `layoutUi(view)` takes the canvas size, the
  safe-area insets, the UI scale, and a plain description of what is open, and
  returns every element as a rectangle in CSS pixels, in draw order. Text scale
  snaps to a whole number of device pixels per font pixel. `hitTest` finds the
  last element under a point, and a panel hides what lies under it. The touch
  controls scale with the UI scale as far as the screen has room; panels sit in
  the space above them. `layoutUi` runs one function per section from the
  `ui-layout-*.js` files (controls, corner readouts, panels, chat, menu), in
  draw order. A new panel is a new function there and one call in `layoutUi`.
- `src/client/ui-pointer.js` routes pointer events over a layout. Each pointer
  is tracked on its own, so several fingers work at once. Buttons and keys act
  on pointer down, because iOS sends no click while another finger is down; rows
  in a scrolling list act on release without a drag; the fullscreen button acts
  on release, because the browser starts fullscreen only from one. Each stick
  follows one pointer. During play, `touch-camera.js` takes simultaneous touches
  before they reach the router. An established control keeps its pointer when
  another finger arrives. The action button uses press, move, release, and
  cancel events.
- `src/client/ui-draw.js` draws a layout through a painter that `render.js`
  provides (rectangles, text, item icons, the QR texture).

`loop.js` builds the view from the scene each frame (`ui-view.js`), calls
`layoutUi`, hands the result to the renderer as `scene.ui`, and `input.js` turns
element actions into the same functions the keys call. `inventory-panel.js` and
`shop-panel.js` hold panel state, including the private trade draft. The in-game keyboard
types into `scene.chatDraft`; a physical keyboard types through `keydown`. No
element has focus, so the system keyboard never opens. The loading screen draws
as soon as the font loads, and `canvas[data-ready]` marks that the world's
textures are ready.

With `?harness`, `window.__od.ui` gives specs the current layout, so a spec taps
an element by its rectangle. `?safe=top,right,bottom,left` simulates safe-area
insets in CSS pixels.

The lower-left region shows a faint idle marker. A touch anywhere within it
starts a floating stick at the press location. Its origin stays fixed until
release, and its knob clamps outside the region.

The lower-right action zone accepts taps and drags without a drawn panel.
Visible buttons use the QR button's square style. Sprint and the bottom-right
item tile take priority over the region behind them. The tile shows the held
item and opens the bag. Desktop shows the held item in the same corner.
Controls respect safe areas. Inventory, conversation, and pickup panels keep
room above the controls.

## Boot errors

The page cannot draw anything until its files load, so a failure there used to
leave a blank screen. An inline style and a classic inline script come first in
`public/index.html`, so they work even when the build's files never arrive. The
stylesheet loads without holding back painting. The script listens for a file
that cannot load, an uncaught error, and an unhandled rejection. Until
`public/js/app.js` sets `data-booted` on `<html>` after `startApp` resolves, it
writes each one onto a full-page panel with the build commit, the time since
load, and the browser's user agent. With no error and no boot after 15 seconds,
it lists the stylesheet and module files still pending, which names the host,
such as jsDelivr. After the boot it stays hidden. The text can be selected and
copied from a phone.

## Input validation

`action-gesture.js` owns the pure gesture transitions. `action-input.js` owns
capability gating, cancellation, target selection, mining renewal, and action
dispatch. `tests/client/action_gesture_test.ts` and `action_input_test.ts` cover
these rules with controlled world ticks and transport records. Explicit pickup,
NPC, and panel priority remain in `interact_test.ts`.

`tests/e2e/action-input.spec.ts` checks interruption, aim cancellation, and
simultaneous touch movement and throwing. `tests/e2e/simple-controls.spec.ts`
checks mining on contact, cancellation on release, and the palette editor.

## Item panel controls

Tap a slot once to select it. Tap it again to hold or take the stack. The bag
has Hold and Drop commands. Pickup and container panels have Take. See
[bag and ground](inventory-and-shop.md#bag-and-ground) and
[trade controls](inventory-and-shop.md#trade).
