# Your own typefaces

27 December 2026

Upload the font files of your brand once, and every design of the workspace can use them by name. Agents see them, too.

![A headline in an uploaded typeface](pictures/fonts.png)

- Add WOFF2, WOFF, TTF or OTF files with the button beside the Font field, under Values, on the Usage page, or by dropping them on the canvas.
- Name, weight and italic are filled in, and you can correct them.
- The typeface shows on the canvas, in Play, in live frames, and in pictures and PDF. HTML, React and Godot exports bring the files along.
- Google is never asked for a typeface that you uploaded.
- It works without an account at `/try`, with files of up to 200 KB.

![The window that takes font files](pictures/fonts-sheet.png)

## Fixed

- A downloaded web page has its uploaded pictures in it. Before, they were missing outside of the server.
- The size fields show the right numbers after a typeface has loaded.

## For who runs a server

- The database gets a new table for typefaces by itself at the first start.
- Uploaded typefaces count toward the room for pictures.
