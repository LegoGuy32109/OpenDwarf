# Open Dwarf vocabulary

Terms for the shared world and the people who connect to it.

## Language

**World authority**: The single source of accepted actions and world state in a
session.

**World host**: The browser that owns and advances a world while its tab is
open. It is the world authority in the current demo.

**Adventure admin** (planned): A participant who can guide play in a session.
The host can lead or grant this role to a joining player. The host browser
continues to advance the world. See [adventure direction](docs/adventure-direction.md).

**Joining player**: A player who connects to an existing world host and controls
an entity in that world.

**Session**: One active shared world and its participants. A session ID lets
players find and join it.

**Join link**: A session-specific address that lets a player join that world
directly. It names the host's build, as in `/b/<label>/join/<session>`, so a
guest runs the same client as the host. The host display presents it as a QR
code.

**Host display**: The TV view that mirrors the world host's player view during a
live session.

**Authored area**: A playable area whose terrain is deliberately placed rather
than generated.

**Chunk**: A 16×16 horizontal region of world tiles across the world view
levels. The first expanded authored area contains four chunks.

**Material**: What a terrain tile is made of: air, stone, or one of seven ores
(coal, iron ore, gold ore, lapis, redstone, diamond, emerald). Every material
except air is solid and blocks movement like stone. Mining a tile leaves a
dropped item of the matching item kind.

**Spawn chunk**: The authored chunk where joining players first appear. Multiple
players may appear on the same tile.

**Entity view**: A player's view limited by current sight and remembered
terrain. Entities that leave sight do not remain as remembered ghosts.

**Sight boundary**: The edge between currently visible and hidden terrain in
entity view. A visible entity can appear partly transparent near this edge.

**Chat hearing range**: The area within five horizontal blocks and four z levels
of a client's entity where another entity's active message text can be read,
regardless of sight. The wider talking range may show only a talking indicator.

**Talking indicator**: A `:0` bubble attached to a speaker whose active message
is too far away to read but close enough to notice. Sight does not control the
indicator.

**Voice**: The pitch, vowel resonance, speed, and seed an entity speaks with. It
is seeded from the entity's id, so every client hears the same voice. See
[ADR 0006](docs/decisions.md#queued-speech-0006).

**Chatter**: The vowel-like sound a voice makes while a bubble reveals. It is
not words.

**Syllable reveal**: A bubble's text appearing one syllable at a time, in step
with its chatter, from the bubble's start tick.

**Speech queue**: A speaker's messages waiting to be spoken. A queued message
starts when the one before it finishes; until then no client receives its text.

**Message piece**: One part of a chat message of at most 40 characters. The
world host queues its pieces in order, and listeners hear the complete message
as one hearing-log line.

**NPC**: An entity controlled by the world. A role or species determines its
behavior. Examples include [Ulgar](entities/ulgar.md) and the [cave bat](entities/bat.md).

**Conversation choice**: A specific line a player can choose to say to an NPC to
ask a question or request an action. Highlighting a choice is silent.

**NPC reply queue**: An NPC's confirmed requests from players, answered one at a
time in order. A player has at most one unanswered request with each NPC.

**Spoken sale**: A sale made by saying "Sell all [ore]" or "Sell all ore" to a
trader. It is a request: the host sells at once, and the NPC's reply describes
the actual result.

**Thought icon**: The small animated icon at the upper left of an entity's head
while its player types, while an NPC prepares a reply, or while its speech queue
holds a message. _Avoid_: Typing bubble, for the new icon

**Murmur**: Quiet, filtered chatter a listener hears from a speaker inside the
talking range but outside chat hearing range.

**Mood**: A list of tags the music player matches tracks against. The game sets
one mood for now; a track plays for a mood when it shares at least one tag.

**Hearing log**: The scrolling panel of speech the player's entity heard during the
session and system lines such as sales receipts.

**System line**: A log line from the game rather than a speaker, such as a
player joining, leaving, or changing names. Features add one through the shared
system-line function.

**UI layer**: The client module that lays out every UI element in CSS pixels
inside the safe area, scales it with the UI scale setting, draws it through the
renderer in the bitmap font, and routes pointer events. The game page holds a
canvas and nothing else visible.

**In-game keyboard**: The keyboard the game draws at the bottom of the safe area
on touch while chat is open. It has QWERTY letters, shift, a page of numbers and
symbols, space, backspace, send, and close, and holds the 240 characters a
message may have. The system keyboard never opens. _Avoid_: On-screen keyboard,
when the system's keyboard is meant

**Master view**: An unrestricted view of the world used to inspect development.
Every player can choose it in the current demo.

**Group stress run**: A 15-minute simulated group session that measures
performance and visual sync while players move, type, and chat on one machine
with about 100 ms round-trip delay. It does not require world interaction.

**Synthetic peer**: A scripted joining player used to load the world host during
a group stress run. It may participate in WebRTC without rendering WebGL.

**Rendered observer**: A stress-run client whose WebGL output is sampled for
visual-sync evidence.

**Destructive terrain edit**: A world change that removes a solid terrain tile.

**Mining**: A destructive terrain edit made by an entity. It always leaves the
tile's item as a dropped item.

**Additive terrain edit**: A world change that places a carried stone item into
the terrain as a solid tile.

**Place**: An additive terrain edit made by an entity. It spends one held stone
and turns an empty tile into stone at once. See
[docs/features/placing.md](docs/features/placing.md).

**Item kind**: A type of item, such as stone, coal, iron ore, gold ore, lapis,
redstone, diamond, emerald, or coin.

**Stack**: Items of one item kind with a count. A tile's dropped items and an
entity's inventory each hold at most one stack per item kind.

**Dropped item**: Items of one item kind that lie on a whole tile. Several kinds
can lie on the same tile, and items of one kind on a tile form one stack with a
count. Their icons take turns about once a second. They stay until picked up or
the session ends.

**Pickup**: Moving a whole stack of dropped items from a highlighted tile into
an entity's inventory. The world host checks reach and gives a contested stack
to the first request. Its system line goes only to the player who picked up.

**Inventory**: The stacks an entity carries. Only the owner receives their inventory.

**Inventory panel**: The bag where a player inspects stacks and selects equipment.
See [inventory and shop](docs/features/inventory-and-shop.md).

**Coin**: An item kind received for selling items. For now the number of coins a
player carries is their score.

**Pickaxe**: An item kind that lets an entity mine while the entity holds it.

**Held item**: The inventory item ready for use. It determines what the player
can do with the action control.

**Highlighted tile**: The current tile target for an interaction. The default
is the adjacent tile in the direction the player faces.

**Interact**: The context-sensitive action control. The target, equipped item,
and open panel determine what a press or release does. See
[controls and UI](docs/features/controls-and-ui.md).

**Mining progress**: The local player's view of a mining action in progress, a
square that grows inside the highlight until the tile breaks. Other players see
only the breaking decal. _Avoid_: Mining bar

**Breaking decal**: Crack marks on a tile that grow while any entity mines it.
Every player who can see the tile sees them.

**Pickup grid**: The dark squares that unfold into the 3×3 tiles around an
entity when it interacts with a tile that holds dropped items. Each square shows
one stack. More than nine stacks show a gray plus, and the selector scrolls
down.

**Stamina**: The sprint reserve of an entity. Sprint uses it over six seconds
and it refills in proportion over twelve seconds while the entity does not
sprint.

**Shopkeeper**: The trader who buys ore in the spawn room. See [Ulgar](entities/ulgar.md).

**Upper room**: The authored room at the top of the tutorial stairwell. Its
east tunnel leads to the generated caves.

**Tutorial stairwell**: The protected passage in the combat room’s northwest
corner that connects it to the upper room.

**Tutorial gate**: The three purple blackstone bricks at the lower entrance
to the tutorial stairwell.

**Upper-room checkpoint**: The respawn destination a dwarf unlocks by entering
the upper room from the tutorial stairwell. It lasts for that dwarf's current
world session.

**Generated terrain**: Terrain outside the authored area, made from the
session's seed.

**Loaded chunk**: A chunk whose tiles the world host holds in memory. Only a
loaded chunk can be read or drawn; a chunk that is not loaded reads as solid
stone until it loads again.

**Pinned chunk**: A loaded chunk that never unloads, such as an authored spawn
chunk.

**Chunk unload**: The world host dropping a loaded chunk's tiles after no player
has been within two chunks of it for 30 seconds. Loading it again generates it
from the seed and applies its edit diff. See
[ADR 0005](docs/decisions.md#terrain-memory-0005).

**Edit diff**: The tiles of one chunk that mining or placing changed, as tile
index and material. It lasts for the session and survives a chunk unload.

**Remembered terrain**: The terrain a joining player has seen, with each tile as
it last saw it and `UNKNOWN` where it has seen nothing. The world host keeps it
for each joining player and the player keeps its own copy.

**Pending reveal**: The tiles of one joining player's remembered terrain that
changed since the world host built its last state packet. The next state packet
carries them as a reveal and empties it.

**Visitor token**: A tab-held identifier used to reclaim a joining player's
place after a connection drop.

**Move intent**: A requested direction with a sequence number. The world
authority decides whether it becomes a move.

**Timed move**: A move between whole tiles with a start tick and duration.
Clients use it to draw continuous sprite movement.

**Stair tile**: A raised tread that a dwarf can climb onto in the direction
it points. The crossing connects neighboring elevations in both directions.

**Elevation step**: A committed move between neighboring z levels while crossing
a one-level terrain height change. It can go up or down. _Avoid_: Climb, when
both directions are meant.

**Forced descent**: A downward elevation step caused by loss of support rather
than movement input. It may repeat until the entity reaches supported ground.

**Entity footprint**: The horizontal area an entity occupies for collision and
terrain overlap. One footprint can overlap several tiles at once.

**Presentation smoothing**: Client-side easing of a remote sprite toward its
latest authoritative position. It does not change world state. _Avoid_:
Presentation buffer

**Trader**: An NPC role that offers a [shop conversation](docs/features/npc-conversations.md).

**Shell**: The small server that serves builds, hands out signaling and ICE
credentials, records history in the database, and shows the admin dashboard. It
is deployed rarely, from the CLI, and each deploy is recorded. _Avoid_: Server,
when the game client is meant

**Build**: The game client (`public/`, `src/client/`, `src/shared/`) at one git
commit. The shell serves its page and loads its files from jsDelivr, so a build
needs only a pushed commit, not a deploy. `/b/<sha7>` opens any build.

**Label**: A movable name for a build, such as `seeded-chunk-gen`. It points to
a branch (and follows its latest commit) or to one commit, and it can be
renamed. `/b/<name>` looks up a label, then a branch, then a commit. _Avoid_:
Slug, tag

**Main**: The build `/` serves. It is a saved commit, changed only by a
promotion.

**Promotion**: Making a build main. Each promotion is recorded with the commit
and the label it came from.

**Shell deploy**: A recorded deployment of the shell, with its commit,
deployment ID, and time.

**Session channel**: The Xirsys signaling sub-channel created for one session.
Peers in a session exchange offers, answers, and ICE candidates through it, not
through the shell.

**Admin dashboard**: The public, read-only page at `/admin` that lists live
sessions, builds and labels, main and its promotions, shell deploys, and session
telemetry.

**Media**: Large assets the game downloads apart from a build, such as music.
They live in the R2 bucket and the shell serves them at `/media/<key>`. See
[ADR 0007](docs/decisions.md#media-delivery-0007).

**Media key**: An object's path in the bucket, such as `music/ACelticTale.ogg`.

**Media index**: A JSON file under `index/` that lists media with keys, hashes
and tags, versioned in its name, such as `index/music.v1.json`.

**Device cache**: The `od-media` Cache Storage cache that keeps downloaded media
on the player's device.

**Offline play**: Starting and playing a single-player world with no network,
served by the build's service worker.

**Sound effect**: A short recorded sample the game plays for something that
happens, such as a step or a mining hit, at a random pitch and speed each time.
See [ADR 0008](docs/decisions.md#world-sounds-0008).

**Sound tags**: The tags a sound effect sample carries in `index/sfx.v1.json`
and a play asks for, from general to specific, such as `step`, `run`, `stone`.

**Sound event**: One sound in the world that the world host records, with tags,
a position, a tick and the entity that made it. Listeners within 12 tiles and 4
levels hear it, whether or not they see it.

**Muffled sound**: A sound event from a source the listener cannot see. It plays
through a low-pass filter, quieter.

**Reach**: The tiles an entity can mine or place on: the 3×3 around its center
tile on the playable plane that it sees now and reaches by an open path.
Explicit legacy fixtures retain 3×3×3 reach. See
[ADR 0009](docs/decisions.md#reach-and-aim-0009).

**Facing direction**: The octant an entity faces. It persists when the entity
stops moving and supplies the default direction for an action.

**Aim direction**: The octant selected for an aimed item action.

**Throwable**: An item capability that permits throwing the item itself in a
selected direction.

**Aimable**: An item capability that permits selecting a direction for its
action. A bow is an example. It does not mean the item itself is thrown.

**Cursor**: Rounded half-opacity white corner brackets on the highlighted tile,
with the held item's icon dimmed when interact would do nothing there.

**Music cue**: The world host's message naming the track that started and the
tick it started on, so every player hears the same music at the same point.
