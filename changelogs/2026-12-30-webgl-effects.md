# WebGL draws effects, and larger designs

30 December 2026

The WebGL canvas now draws almost everything that the editor can set. Before, one gradient or one blend mode in a design was enough
to draw all of it with HTML.

**New in WebGL**

- Linear, radial and conic gradients, also repeated and several in one layer.
- Inner shadows and text shadows.
- Opacity, filters and blend modes of a layer with all that is in it, and background blur.
- `object-position` of pictures, and texts that end in an ellipsis.

**Larger designs**

- A design holds up to 50,000 layers. It was 20,000.
- When a change of an agent would go past that limit, nothing of it is made, and the answer says how many layers there is room for.
  Before, a copy could be made in part.
- An agent reads each reason for a refusal once, with how many times it applies.

**Fixed**

- WebGL drew a picture over the border of its layer.

**Good to know**: A few properties still make the canvas use HTML while that design is open: a picture as a background, a gradient on
letters, masks and `clip-path`, a border with several colours, and `object-fit: none` or `scale-down`. The design looks the same.
