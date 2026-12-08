# Targeting and aim

The game draws a yellow arrow beside the local player while a stone or coin
throw is aimed. Releasing the action or returning to neutral removes it.
Movement alone draws no arrow. The world tile outline and its floating held
item are hidden. Mining still shows breaking cracks, and the pickup grid keeps
its own selector.

Action targeting still uses the aimed tile or the retained movement direction.
`__od.cursor()` remains a test and debugging probe for this target. Guest
equipment in that probe comes from the reliable private item feeds.
