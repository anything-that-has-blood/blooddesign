# Canvas and layers

The canvas shows the screens of a page. The panel on the left lists their layers, and the panel on the right changes what you selected.

## Move around

- **Move the view**: scroll with two fingers, drag with the middle mouse button, or press H and drag.
- **Zoom**: pinch, or press + and -.
- **Show everything**: press Shift 1.
- **Show the selection**: press Shift 2.
- **Hide the panels**: press Ctrl \\, or ⌘ \\ on a Mac.

## Select layers

- Click a layer to select it, and double-click to go into a frame.
- Hold Shift and click to select several layers.
- Press Enter to select what is inside a frame, and Shift Enter to select the frame around a layer.
- Press Alt and an arrow key to go to the next layer in the same frame.

## Draw

| Tool | Key | What it makes |
|---|---|---|
| Frame | F | A screen, or a container for other layers |
| Box | R | A rectangle |
| Oval | O | A circle or an oval |
| Text | T | A text |
| Line | L | A line |
| Arrow | Shift L | A line with a head |
| Pen | P | A path with straight and curved parts |

Drag on the canvas to draw. To change the points of a path later, double-click it.

![An arrow between two cards, and a curve drawn with the pen](../changelogs/pictures/drawing.png)

## Combine shapes

Select two or more boxes, ovals or drawings. Then choose one of these in the panel on the right:

- **Union** joins the shapes.
- **Subtract** cuts the other shapes out of the one at the back.
- **Intersect** keeps only the part that all shapes share.
- **Exclude** keeps everything except that part.

The result has the style of the shape at the back. The shapes themselves are gone, but you can undo it. Frames with layers in them, texts and images cannot be combined.

## Add images

Press Shift I to choose a file, or drop it on the canvas. You can also paste an image.

Double-click an image to choose which part of it shows.

![A picture of a ferry while it is cropped](../changelogs/pictures/crop.png)

## Fills, borders and effects

Select a layer and open **Design** in the panel on the right.

- **Fill**: a colour, a gradient or a picture. A layer can have several fills.
- **Border and corners**: width, colour and style of the border, and the corner radius.
- **Effects**: opacity, shadows, blur, blur of what is behind the layer, and blend modes.
- **All styles**: the CSS of the layer. Add a rule here when no field has it.

To use the style of one layer on others, right-click it and choose **Copy style**. Then select the others and choose **Paste style**.

## Pages

A design can have several pages. In **Layers**, click **New page** to add one.

## Limits

A design holds up to 50,000 layers.
