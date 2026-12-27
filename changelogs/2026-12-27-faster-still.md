# Even faster to open

27 December 2026

The last release made the first visit much shorter. This one takes about another second off it. When you come back, a small design is there in 0.7 seconds instead of 1.4, and one with 12,000 layers in 2.7 instead of 3.3.

![How long a phone needs until the design is there: at first, after the last release, and now](pictures/faster-still.png)

- **A smaller engine.** It is almost a third smaller, and all files of the page are compressed further. A first visit to a small design takes 0.54 MB. At first it took 2.6 MB.
- **No waiting for the line.** The design shows as soon as it is there. Before, it waited until the page could hear the changes of others. If somebody changes the design in that moment, the page notices and catches up.
- **Quicker with large designs.** The engine reads a design without copying it first, and checks its styles faster.

The phone in these measurements is a simulated one, with a slow connection (1.6 Mbit/s) and a slow processor.

## For who runs a server

- Nothing to do. The image holds the page's files compressed with brotli, beside the plain ones, and the server gives each browser what it can read.
