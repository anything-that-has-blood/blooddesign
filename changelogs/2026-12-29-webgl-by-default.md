# WebGL by default

29 December 2026

The graphics card now draws the canvas, on computers, tablets and phones. Moving, zooming and dragging in large designs takes less
time; the numbers are in [the changelog before this one](2026-12-29-faster-webgl.md).

- A design opens as HTML and changes over when its words and pictures are ready.
- A design that uses something WebGL does not draw yet stays with HTML, such as gradients, blend modes, inner shadows, text shadows,
  text that ends in "…", or opacity for a group of layers. The same happens without a graphics card, or when the browser takes it away.
- When a browser ends a page while WebGL draws it, that tab uses HTML for a day.
- `?painter=webgl` and `?painter=dom` do nothing any more.

**Fixed**

- The editor could stay at "The editor did not load" when its engine arrived damaged or a phone dropped the connection. It now tries
  again by itself, without the copy that the browser kept, and the message says why it failed.
