# Spider

A spider closes the gap by sprinting, then stops and crouches. Players can see
the crouch and hear the charge. Its duration and aim stay hidden. A player who
dodges after seeing the crouch can make a committed attack miss.

- A short charge releases a bite with the reach and timing of an enemy punch.
- At half charge the spider lunges two tiles. At full charge it can cover three.
  The first blocking body or wall stops it. A dwarf struck by the lunge takes
  one damage, and the spider needs half a second to recover.
- The spider usually bites at close range. When low on stamina it can charge a
  longer lunge to reach across a gap. Losing the target while crouched cancels
  the attack.
- The spider has three health. It calls when it spots a dwarf and occasionally
  while idle. Its charge, lunge and death have distinct sounds.

See [spider behavior](../src/shared/spider.js),
[attack scenarios](../tests/shared/spider_test.ts) and
[the authored arena](../docs/features/combat-fixtures.md#authored-chambers).
