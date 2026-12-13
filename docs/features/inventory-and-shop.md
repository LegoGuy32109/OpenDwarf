# Inventory and shop

## Inventory

Open the bag with E, the gamepad's Y button, or the bag control. Each carried
kind has one stack and count. The selected row starts on the held item. With
the hotbar active, tapping a stack selects it for assignment. Equipping a new
tool takes the same time through the bag as it does through the hotbar.
Changing tools cancels mining. Players can still move with the bag open, and
nearby players see their thought icon. See [hotbar rules](hotbar-and-melee.md#hotbar-rules)
and [menu navigation](controls-and-ui.md#menu-navigation).

## Shop

Choose “I have ore to trade” in the conversation with a nearby trader such as
[Ulgar](../../entities/ulgar.md). The item list shows quantities and coin totals.
Choose one ore kind to sell the whole stack or “Sell all ore” to sell every
priced stack. Coal pays 1 coin per piece, iron ore 3, lapis and redstone 4,
gold ore 8, emerald 15 and diamond 20. The [price table and sale rule](../../src/shared/shop.js)
define which items a trader buys.

The host checks the sale against the player's inventory and distance from the
chosen trader. An accepted sale exchanges the ore for coins at once and gives
only the seller a receipt in the hearing log. Nearby listeners can hear the
player's request and the trader's reply. Walking away closes the panel. The
confirmed transaction and its reply stand. The player's coin count is their
score. See [spoken sales](npc-conversations.md#spoken-sales) for refusals and
replies when the player has nothing to sell or cannot carry the coins.

Item kinds, stacks, and pickup are in [mining and items](mining-and-items.md).
