# NPC conversations

A nearby trader can hear a player speak and reply in the world. The spawn-room
trader is [Ulgar](../../entities/ulgar.md).

## What a player sees

Highlight the trader's tile and interact from a neighboring tile. The panel
shows the trader's name, description, and available lines. Opening the menu and
highlighting a choice are silent. Choices stay private until confirmed.

While the menu is open, the player's thought icon shows (the bag does the same).
The icon goes away when the menu closes.

Confirming a choice speaks that line. The host speaks it through the player's
own speech queue, so it gets a bubble, chatter, and syllable reveal like typed
chat, and anyone who can hear the player hears it under the usual hearing rules.

- "I have ore to trade" speaks the line and opens a private trade draft.
  Back returns to the conversation with that choice still selected. The draft
  opens immediately. The host checks each submitted offer.
- "What do you buy?" speaks the line, and the trader answers it.

Navigation follows the shared model (see
[controls and UI](controls-and-ui.md#menu-navigation)): IJKL, the D-pad, or the
right stick move the selection; Space, ZR, the interact button, or a tap
confirm; Q, Escape, B, or the Back button go back one level. A newly opened menu
needs a fresh confirm press. WASD and the left stick still move the player.

Walking out of reach of the NPC being talked to (`reachesTrader`) closes the
menu and its thought icon. A line already spoken, and a reply already being
prepared, finish normally. Hearing still depends on the listener's distance.

## The reply queue

`src/shared/npc-conversation.js` holds the rules, and `createConversations` runs
inside the simulation (`simulation.js`), so the world host owns them. The
authored text is in `src/shared/dialogue.js`, a plain-data module with one
string per line. Edit those strings there. Sale lines use `{items}`, `{pieces}`,
`{coinsText}`, and `{maxStackCount}` placeholders. The conversation code fills
them from the accepted sale outcome.

A player confirms a choice by sending `talk` with the NPC id and a choice id. A
guest names the choice only; the host picks the reply. The host checks that the
player exists, that the NPC is a trader, that the player is in reach of its tile
on the same level (`reachesTrader`), that the choice is known, and that the
player has no unanswered request with that NPC. A refusal changes nothing, and a
guest gets `talk-result` with the reason.

A choice with replies adds one request to the NPC's queue. The host picks the
reply line at once, at random from the choice's three authored lines
(`BUY_REPLIES` for "What do you buy?"), so every listener hears the same line.
Requests are answered one at a time, in order. For the request at the head of
the queue, the NPC:

1. waits until the asker's own line has finished speaking and its previous reply
   has finished speaking;
2. shows its thought icon (`typing`) for the thinking delay;
3. speaks `<asker's name>, <reply>` through its own speech queue.

The thinking delay is `thinkingTicks(reply, roll)`: one to three seconds, longer
for a longer reply, with up to half a second of random jitter. It does not
choose the reply text, so an authored reply of any kind can use it. A player has
at most one unanswered request per NPC. The request is answered when the NPC
speaks its reply. While waiting, the player can browse and move. Another
player's request waits in the queue behind it.

## Code

- `src/shared/npc-conversation.js`: the choice and reply rules, thinking delay,
  and the reply queue.
- `src/shared/dialogue.js`: authored NPC dialogue and its edit instructions.
- `src/client/shop-panel.js`: the panel's two levels, the conversation and the
  trade draft. `menu-nav.js` names them `shop` and `shop-items`; `parentLevel`
  makes the conversation the parent.
- `src/client/client-actions.js`: `talkRequest` sends `talk` (with a `sale` for
  a spoken sale) and `submitTrade` sends the draft. `typing` keeps the thought
  icon up while the panel is open.
- `src/shared/control-wire.js`: the `talk` schema the host checks.

## Trade offers

Offer Trade sends both selected lots and the trader stock revision. The host
checks the same reach and unanswered-request rules as conversation choices.
On success, the player speaks their offer and the trader queues an answer.
Only the player receives the receipt with the items and coins exchanged.
On rejection, the draft stays open with the reason and current stock. See
[prices and settlement](inventory-and-shop.md#trade).
