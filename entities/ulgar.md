# Ulgar

Ulgar is on hold and appears only in trader fixtures. In those fixtures, he buys
and resells ore from the north side of the spawn room. He stands in place, occupies his tile, and
is safe from sword swings. From a neighboring tile a dwarf can ask what he
buys or offer ore and coins. Browsing the choices is private. Once the player
commits to a line, nearby listeners can hear the exchange. Ulgar answers one
dwarf at a time and addresses each by name.

[NPC conversations](../docs/features/npc-conversations.md) owns the rules for
speaking and waiting for replies. [Inventory and shop](../docs/features/inventory-and-shop.md)
owns pricing and settlement. See [Ulgar's lines](../src/shared/dialogue.js)
and [conversation scenarios](../tests/shared/npc_conversation_test.ts).

## Shared purse

Ulgar starts each session with 1,000 coins. All players trade against the same
purse and ore stock. He adds coins for a surplus offer up to his available
balance. See [prices and settlement](../docs/features/inventory-and-shop.md#trade).
