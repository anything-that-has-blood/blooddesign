# Motion between frames

27 December 2026

A click in Play can now lead to the next frame with motion, in place of a hard cut.

![A ferry list opens one crossing: the picture grows into its new place. Then a ticket comes up from below.](pictures/motion.gif)

- Pick a layer, set where it leads under "Click, hover and press", and choose how the next frame comes: fade, from a side, from below or above, or "Move layers".
- "Move layers" takes layers with the same name in both frames from one place to the other. They change their size and colour on the way, and everything else fades.
- Going back plays the same motion the other way round.
- Shared links play it, too. People whose computer asks for less motion see the frames change at once.
- Agents set it with `data-motion="move 350"` beside `data-link`.
- A browser that does not know view transitions changes the frame at once, as before.
