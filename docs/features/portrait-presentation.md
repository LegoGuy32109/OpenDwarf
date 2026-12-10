# Portrait presentation

The canvas keeps its full viewport and camera framing. Inside the safe area,
the movement stick and chat sit low on the left, with the action zone to the
right. The equipped-item tile opens the bag and sits below Sprint at the bottom
right.
Escape sits at the top center. There is no touch hearing-log button or look
stick. Landscape uses the same arrangement. The in-game keyboard replaces the
controls while typing; inventory and conversation panels fit above the lower
controls. Control sizes stop growing when the safe area has no more room.
The idle joystick and action guides are faint filled circles. The joystick's
active base and the attack guide appear at their respective touch origins.
Holding a melee attack shows eight outline dots around the press. Dragging
past the dead zone fills the dot for the current attack octant.
Pickaxe and stone holds show the square version of the guide. A directional
drag marks the selected world tile with the first frame of the square
progress sprite.

`ui-pointer.js` owns each pointer independently. Its optional `onInteract`
callback receives press, move, release, and cancel for the action button, with
CSS coordinates and the original press coordinates. Moving or releasing outside
the button keeps that ownership. A second action pointer cannot take over. Focus
loss cancels rather than releases. With the callback installed, the button does
not also invoke ordinary action/release callbacks. Callers without it retain the
existing button behavior.

The gold world arrow shows the throw direction during a directional drag.
The input feature owns item eligibility, the dead zone, cancellation, and
dispatch.

Planar rendering and terrain variants are described in
[render performance](render-performance.md); facing and aiming markers are in
[cursor](cursor.md). The source art and atlas build procedure are recorded in
[Excalibur attribution](../../art/excalibur/README.md).

## Checks and integration boundary

`tests/client/ui_test.ts` covers simultaneous movement/action ownership, release
outside bounds, cancellation, fallback buttons, safe areas, panel space, and
equipped icons. `tests/client/planar_render_test.ts` checks planar surfaces,
remembered tint, patch continuity, cache invalidation, and matching mesh values.

`tests/e2e/portrait-presentation.spec.ts` checks 390×844 portrait, 320×568 with
safe-area insets, and 844×390 landscape. It compares terrain pixels between
dynamic and cached paths and captures screenshots and interaction video for
controls, inventory, and keyboard. Its planar world, active aim,
and flight entries are explicit presentation fixtures. Integrated touch aiming,
throw simulation, cancellation, and host/guest journeys require the world,
action, and input branches and belong to integration issue #134.
