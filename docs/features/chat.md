# Chat

Speech belongs to a place in the world. Two dwarves on opposite sides of a wall
can talk if they stand close enough. Hearing someone leaves their sprite and
name subject to the usual sight rules. Each listener gets their own feed.

## Speaking

Press T to speak or `/` to enter a command. Enter sends and Escape closes the
draft. On a phone the chat button opens the in-game keyboard. A message can
hold 240 characters. The composer shows the remaining count in the last 40.
Use `/nick Josh Hale` to choose a name unique to the world. For the view
commands, see [sight](sight.md).

## Who hears what

Within about five tiles, listeners can read the words. Farther away, up to
about twelve tiles, they can tell someone is talking and see a `:0` indicator.
Beyond that, speech drops out of their feed. A small buffer at each boundary
keeps the bubble from flickering as a dwarf moves. In multilevel fixtures,
speakers more than four levels apart are out of hearing range.

## Queued speech and the reveal

A speaker delivers one message at a time. Longer messages break into readable
pieces of up to 40 characters. Words appear syllable by syllable with the
speaker's [chatter](chatter.md). Each bubble occupies its final size from the
start and lingers after the last syllable. Up to three started bubbles can
remain visible. Five messages can wait their turn. A full queue refuses the
next message.

Nearby listeners see a three-dot thought bubble while someone types or has a
message waiting. Only speech that has begun reaches a listener. The hearing
log joins the pieces the listener heard into one line per message. The log
also records joins, departures and name changes.

[Hearing rules and tests](../../tests/shared/chat_test.ts) ·
[Speech queue tests](../../tests/shared/speech_queue_test.ts) ·
[Decision on queued speech](../decisions.md#queued-speech-0006)
