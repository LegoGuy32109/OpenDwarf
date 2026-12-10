# Targeting and aim

The game draws a yellow arrow beside the local player while a coin
throw is aimed. Releasing the action or returning to neutral removes it.
Movement alone draws no marker. With a pickaxe equipped, the square marks
non-mineable targets during touch drag or keyboard aim before Space is
pressed. Mineable tiles use breaking cracks as feedback. Stone placement
shows the square while aiming with IJKL or holding the touch action control.
Valid placement previews the block at half opacity. The pickup grid keeps
its own selector.

Action targeting still uses the aimed tile or the retained movement direction.
`__od.cursor()` remains a test and debugging probe for this target. Guest
equipment in that probe comes from the reliable private item feeds.
