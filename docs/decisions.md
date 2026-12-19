# Design constraints and their reasons

These choices explain why related features share a constraint. The linked
feature pages own the current rules. The numbers match ADR references in code.

## Browser-hosted sessions 0001

The host browser owns the live [session](features/networking.md). A group can play without a continuously running world server. Host upload grows with the group, and losing the host ends the adventure.

## Continuous movement 0002

Dwarves [move continuously](features/movement.md) through tiled terrain. A player can stop between tile centers. Collision must account for the dwarf's footprint.

## Seeded terrain 0003

Generate [terrain](features/world-and-terrain.md) in seeded chunks. Players can explore beyond the authored area and revisit the same landscape regardless of exploration order.

## Build promotion 0004

The [shell serves clients by commit](features/shell-and-builds.md). A client preview needs only a pushed build. Explicit promotion lets people test it before changing production.

## Terrain memory 0005

Send [terrain changes](features/networking.md#terrain-reveals) per viewer and retain world edits when chunks unload. A long expedition should keep its discoveries without repeatedly sending every tile the party has explored.

## Queued speech 0006

Use one speech schedule for [bubble text and chatter](features/chatter.md). A listener hears the syllable as its text appears. The host can reveal queued speech when it begins, including to listeners who arrive mid-conversation.

## Media delivery 0007

Store [large media](features/media.md) separately from game builds and cache it on the device. Adding a track should require no shell deployment, and a returning player can reuse downloaded content.

## World sounds 0008

Separate [world sound events](features/sound-events.md) from sample playback. The same event can alert a creature and play a varied sound for each listener. Muting a device leaves world behavior intact.

## Reach and aim 0009

Keep [aim and action reach](features/reach.md) distinct. A player can point freely. Each action still depends on what their dwarf can see and reach, across input devices.

## Trader NPCs 0010

Give [Ulgar](../entities/ulgar.md) the same entity rules as other NPCs. A merchant occupies space and speaks through ordinary local conversation, so trading fits the shared world.

## Single-plane play 0011

Play on one plane while retaining the existing chunk layers. Flat play supports portrait navigation and preserves the terrain streaming and edit machinery. The [tutorial stairwell](features/tutorial-dungeon.md#stair-exit) adds an explicit exception for player movement between planes. See [world and terrain](features/world-and-terrain.md).
