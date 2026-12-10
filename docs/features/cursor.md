# Targeting and aim

The game draws a yellow arrow beside the local player while a coin
throw is aimed. Releasing the action or returning to neutral removes it.
Movement alone draws no marker. A grid-snapped square marks the selected
tile while the player aims a pickaxe or stone action with IJKL, a right
stick, or a touch drag. Valid stone placement previews the block at half
opacity. Mining shows breaking cracks, and the pickup grid keeps its own
selector.

Action targeting still uses the aimed tile or the retained movement direction.
`__od.cursor()` remains a test and debugging probe for this target. Guest
equipment in that probe comes from the reliable private item feeds.
