# A canvas drawn with WebGL, to try

28 December 2026

The canvas can now be drawn by the graphics card. It is a trial and off by default: add `?painter=webgl` to the address of a design to turn it on, and `?painter=dom` to turn it off. The browser tab remembers the choice.

- In a test design with 179 pictures on a page, moving the view by hand took 4 to 4.6 ms of work for each frame, down from 6.6 to 8 ms.
- Designs look the same in both. In our comparisons, small differences remain at the edges of letters and shapes.
- On phones and tablets it loads only pictures near the view, as large as they show, so that large pages stay within the memory of the browser.
- If the browser stops it, the page opens again with the usual drawing and shows what happened last.

Known limits: on phones and tablets, screen readers do not find the words of a design while it is on. Dragging a screen is not faster yet.
