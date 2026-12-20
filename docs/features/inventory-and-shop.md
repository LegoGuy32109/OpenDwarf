# Inventory and shop

The bag, pickup grid, containers, and trade draft use terminal frames on the
game canvas. See the [interactive studies](../mockups/inventory.html) for their
visual references.

## Shared presentation

- See [inventory](../mockups/inventory.png), [pickup](../mockups/pickup.png),
  [chest](../mockups/chest.png), [corpse](../mockups/corpse.png) and
  [trade](../mockups/shop.png). The game stays visible around each panel. The lavender frame uses the
  same stroke weight as the font. The top and bottom edges line up with
  the caption dashes, with a character cell of space on either side.
- The 8×16 font and 16×16 item sprites scale in whole pixels. Drawn cells
  match their hit targets and display quantities up to 9999.
- An orange outline marks focus. Brown fill and a muted gold edge mark the
  held item. A focused held item shows both.
- Put the title on the top edge and Q-Quit at top right. Q, Escape, B and
  touch Back leave one level. Explain active commands along the lower edge.
  Touch shows tappable verbs. Preserve walking where allowed, menu input
  priority, stick repeat and the thought indicator. One press performs one
  action, including the press that closes a panel.

## Bag and ground

1. E, Y or the bag control opens on the held kind. Show the focused name
   and quantity above a compact grid. The bag uses six columns on desktop and
   four on phones. Use the actual column count for IJKL, D-pad and stick
   navigation. Clamp at edges and keep focus by kind when stacks change.
2. First tap selects, even on the initially focused cell. A second tap on
   the same cell holds it. Space, Hold or gamepad confirm holds immediately.
   Switch through the regular equip path, cancel mining as today and close
   on success. Preserve the equip delay. Explicit hotbar assignment remains
   available without equipping on the first tap.
3. Space-Hold and X-Drop belong on the bottom edge. X or Drop transfers
   exactly one unit to the player's current center tile on the same level.
   Keep the bag open. Update the count immediately without confirmation.
   On exhaustion remove the row, choose a valid neighbor and reconcile held
   and hotbar references. Clear an exhausted held kind and any belt slot
   or pending switch that references it. Use an empty hand until the player
   equips again. Empty bags remain closable. On rejection restore the
   authoritative count and show the reason.
4. Keep like kinds together. Draw terrain, drops, then entities. Use the
   existing one-second cycle per kind and show counts over one. Suppress
   overlap pickup for the dropper's own dropped kind on that tile until
   their footprint leaves the pickup area. Another player may collect it.
   Preserve normal mining pickup. Clear suppression on departure, removal
   or disconnect. See the [drop sequence](../mockups/drop.mp4).
5. Use the pickaxe or an empty hand to pick up items or browse containers.
   With the [square tile marker](../mockups/target.png), Action or Space
   takes one stack directly, even if it contains many units. Several
   distinct kinds open a 3×3 grid. Keep circular entity targeting separate.
   IJKL selects, Space-Take transfers the whole selected stack. On touch
   tap to select, then Take or tap the same cell again. Refresh after each
   transfer. Close when empty, out of reach or dismissed. Retain scrolling
   and the overflow indicator beyond nine kinds. A stale selection must
   never take the item that moved into its old index.

## Containers

Use one take-only grid for a chest and a player corpse. Show the source
title, focused stack and the same Take and Quit controls. Use four columns
at reference size. Action opens a container even for a single kind. A take
moves one whole stack to the actor's bag and leaves other contents intact.
Keep the source open while in reach. Show Empty for an exhausted chest.
The source owns identity, location, access and contents. Share selection, display and
transfer checks with pickup. Keep bags, dropped tiles and container stores
distinct. Chests appear in test fixtures. Player deaths leave corpses.

### Death, loot and spawn

- On each lethal player transition, create exactly one host-owned corpse
  at the final death tile and level. Retain the dead player's appearance
  and rotate the dwarf sprite 90 degrees around its center. Show it lying
  on its side immediately. Keep the corpse visible after respawn. Avoid
  a second upright body during the death fade. Render loose drops below
  the corpse and living entities above it. A corpse cannot block movement,
  act, take damage or be collected by overlap. Leave NPC deaths alone.
- Move the entire old bag into the corpse once, including equipped gear,
  extra tools and coins. Hotbar references are not additional items.
  Cancel pending actions and equip state. Keep contents independent of
  the respawned player and of subsequent deaths, even after disconnect.
  Remove empty corpses, including a death with no possessions.
- Anyone within normal pickup reach on that level can select the square
  tile and use Action or Space to open the corpse inventory. Open the
  panel even for one stack. A successful last take removes the corpse and
  closes its panel for all viewers. A failed take leaves the stack intact.
  Keep multiple bodies on a tile distinct by death ID. When a tile has
  multiple sources, Action opens a source list first. List corpses newest
  first, then chests, then loose items. I/K and controller directions
  select a source. Space, controller confirm or a tap opens it. Back
  returns to the list while at least two sources remain. Otherwise return
  to the tile target. A tile with one source opens it directly.
- Every fresh player spawn and respawn grants exactly one pickaxe and one
  stone sword. Old possessions stay in the corpse. Preserve full health,
  respawn delay, tutorial checkpoints and mode-specific hotbar availability.
  Rejoining an existing living actor or reopening a bag grants nothing.
  The two new tools are independent of the old bag in the corpse.

## Trade

Ulgar starts with **1,000 coins per game session**. All players
trade against the same host-owned balance and stock. Debit payouts and
credit coins received. Never refill on menu open, player join, reconnect,
death or level change. A new session starts at 1,000, with coins as Ulgar's
only starting stock. He resells priced ore acquired from players. Coins
and the kinds in the existing ore price table are eligible on both sides.
Fixtures may seed merchandise.

For example, one player sells six iron ore for
18 coins. A second buys back one iron ore for 3 coins. The purse goes from
1,000 to 982 to 985, and five iron ore remain. A late joiner sees both
values.

Choose “I have ore to trade” in the trader conversation. Put the player's rows on
the left and the named trader's on the right. Pin coins first on each side,
including zero. Show icon, name, offered quantity / owned quantity and unit
price. Scroll longer lists independently as needed. Show Total in coins
under each column, counting exactly the selected quantities including coins.
Keep Offer Trade at upper right, Clear at bottom
left and Space-Edit or Space-Done at bottom right.

| State           | Input         | Result                                                                                                                                                                                                                                                       |
| --------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Browse          | I/K, J/L      | Move up/down or switch sides. Keep the closest valid row.                                                                                                                                                                                                    |
| First row       | I             | Focus Offer Trade. K returns to the first row on the previous side. Space submits only while the button has focus.                                                                                                                                           |
| Row             | Space         | Enter quantity editing. Space again returns to browsing without submitting.                                                                                                                                                                                  |
| Edit            | I/K           | Change rows in the same column. Stay in edit mode.                                                                                                                                                                                                           |
| Edit            | J/L           | Subtract/add one. Shift steps by five. Ctrl steps by 20% of the full owned stack, rounded to nearest with a minimum of one. Clamp to zero and stock. When both modifiers are held, use the percentage step. Support Alt as a fallback for browser shortcuts. |
| Either row mode | Shift+Space   | Set a partial or empty row to all, or a full row to zero. End in browse mode.                                                                                                                                                                                |
| Touch           | Tap a row     | Select it. Offer −20%, −1, All/None, +1, +20% and swipe scrolling. No Up/Down buttons.                                                                                                                                                                       |
| Any             | Clear or Quit | Clear resets both offers. Quit discards the draft and returns to the parent menu. Neither moves items.                                                                                                                                                       |

The D-pad and look stick use the same directions as IJKL. ZR confirms.
The panel shows step modifiers during quantity editing.

### Settlement examples

One coin is worth 1c. Coal costs 1c, iron ore 3c, lapis and redstone 4c,
gold ore 8c, emerald 15c, and diamond 20c. See the
[price table and settlement rule](../../src/shared/shop.js).
Refuse empty offers and offers where the player gives less value than they
request. The player adds coins manually. For an accepted offer, let P and T
be the displayed player and trader totals. The trader adds
`min(P - T, trader coins owned - trader coins selected)` coins once.
Accept even if this leaves the player giving more. Show the actual transfer
in the receipt. Reset the draft and refresh both inventories on success.
Keep the draft open on rejection, reconcile quantities with current
stock, and require a new confirmation. An empty participant coin stack
remains visible with zero quantity.

| Player gives     | Trader offers               | Trader owns | Result                                                  |
| ---------------- | --------------------------- | ----------- | ------------------------------------------------------- |
| 6 iron ore (18c) | 2 gold ore (16c)            | 20 coins    | Trader adds 2 coins.                                    |
| 6 iron ore (18c) | 2 gold ore and 1 coin (17c) | 1 coin      | Trader pays only the selected coin. Accept the surplus. |
| 6 iron ore (18c) | 2 gold ore (16c)            | 0 coins     | Accept with no payment beyond the ore.                  |
| 5 iron ore (15c) | 2 gold ore (16c)            | 20 coins    | Refuse. Add one player coin and the exchange is even.   |

## Host ownership

The host derives the actor and drop location from the world. Takes identify the
kind and the ground stack or container the player inspected. A take moves the
entire stack only when it fits. Offers include the trader ID and stock revision.
The host validates both final inventories before moving any items.

The item feed shows nearby observers the containers they can see. It includes
contents for viewers in pickup reach. Only the owner receives their bag.
Eligible viewers receive current trader stock, including on a late join.
Trade receipts go to the player who submitted the offer. Nearby listeners hear
the spoken request and queued reply under the [usual hearing rules](npc-conversations.md).

The [multiplayer browser scenarios](../../tests/e2e/item-sources.spec.ts) cover
manual drops, chest transfer, a shared purse, and contested corpse loot.
