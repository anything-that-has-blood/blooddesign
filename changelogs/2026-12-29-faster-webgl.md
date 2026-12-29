# A faster WebGL canvas, still to try

29 December 2026

The canvas that the graphics card draws does less work for each step. It is still off by default: add `?painter=webgl` to the
address of a design to turn it on, and `?painter=dom` to turn it off.

Milliseconds of the page for each frame, in Chrome on a Mac mini, in a design with 20,000 layers on 40 screens:

| | HTML | WebGL before | WebGL now |
|---|---|---|---|
| Move the view | 17 | 4 | 4 to 5 |
| Zoom | 18 to 24 | 12 | 8 to 9 |
| Drag a screen with 550 layers | 18 | 19 | 6 |

- A drag moves the quads that are there. The page is read again only when it begins and ends.
- After a change, only the layers that changed are asked for their look, and only new quads go to the graphics card.
- Words stay sharp while something beside them changes.
- Screen readers find the words of a design on phones too.
- Lines of a drawing that reach over its edge are no longer cut off.

**Good to know**: Frames can lie up to half a pixel of the design beside where HTML shows them. Chrome moves them to whole
pixels, and the painter draws them where they are.
