# Figma

Bring a Figma file into blooddesign with its layers, components, variables and pictures.

## Import a file

1. In Figma, open the **File** menu and choose **Save local copy**.
2. In blooddesign, click **Import** on the home page and choose **Figma file**. Or drop the file on an open design.
3. Choose the pages to import.
4. Click **Import**.

![The window that asks which pages to import](../changelogs/pictures/figma-pages.png)

At the end, a list says what looks different from Figma. One undo takes the whole import back.

## Paste from Figma

Copy layers in Figma and paste them on the canvas. Figma does not copy pictures, so they are grey until you import the file.

## What comes along

| In Figma | In blooddesign |
|---|---|
| Auto layout | [Auto layout](layout.md) |
| Components and variants | [Components](components.md) with variants. Copies stay linked. |
| Variables | [Values](values.md), with their dark side |
| Pictures and drawings | Pictures and drawings |

If your workspace does not have a typeface of the file, you choose between Inter and Google Fonts. To use the right one, [upload it](text.md#upload-a-typeface) first.

## Let an agent import it

Ask your agent to import the file. It uses the tool `import_figma` and gets the names of the pages and components, so it can go on with them.

## Limits

- FigJam boards and Figma Slides cannot be imported.
- A design holds up to 50,000 layers. If your file has more, import some of its pages.
