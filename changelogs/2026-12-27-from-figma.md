# Designs from Figma

27 December 2026

Bring a Figma file here and go on with it: with layers, components, values and pictures. Your agent can do it, too.

![Two ferry tickets that came from Figma, one light and one dark](pictures/figma.png)

- In Figma, choose **Save local copy** in the File menu. Then choose **Import from Figma** in the list of designs or in the menu of a design, or drop the file on the canvas.
- Or copy layers in Figma and paste them on the canvas. Figma does not copy pictures, so those are grey until you import the file.
- Auto layout stays auto layout. Variables become values, with their dark ones. Components stay components, with their variants.
- You choose the pages, see how far it is, and hear at the end what looks different from Figma. One undo takes all of it back.
- When your workspace does not have a font of the file, you choose between Inter and Google Fonts.

![The window that asks which pages to import](pictures/figma-pages.png)

## For agents

- The new tool `import_figma` gives a command that sends a `.fig` file from your computer into a design. Its answer has the ids of the pages, frames and components, so that the agent can build new screens from them.

## Good to know

- Copies of components become plain layers. A design holds 20,000 layers.
- FigJam boards and slides cannot be imported.

## For who runs a server

- Requests may now have up to 41 MB, for Figma files of up to 30 MB that agents send. A proxy in front has to let them through.
