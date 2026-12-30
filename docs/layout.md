# Auto layout and grids

Auto layout arranges the layers of a frame and keeps their spacing when the content changes. It uses CSS flexbox and grid, so the exported code has the same layout.

## Add auto layout

1. Select a frame.
2. In **Design**, go to **Layout** and choose a direction: **Down**, **Across** or **Grid**. Or press Shift A.

## Set spacing and alignment

- **Gap** is the space between the layers.
- **Padding, all sides** is the space between the border of the frame and its layers. Click **Each side** to set the sides separately.
- **Distribution** says what happens with the room that is left: **Packed** keeps the layers together, **Space between** spreads them.
- **Alignment** places the layers across the direction of the layout, such as **Start**, **Centre** or **Stretch**.
- **Go on in a new line** lets layers wrap when the frame is too narrow.

## Set how a layer takes its size

Select a layer in the frame. Next to its width and height, choose one of these:

- **Fixed** keeps the size that you enter.
- **Fit content** makes the layer as large as what is in it.
- **Fill the frame** takes the room that is left in the frame around it.

Under **Min or max**, you can set a minimum and a maximum width and height.

## Use a grid

Choose **Grid** to arrange layers in columns and rows.

- **Columns** and **Rows** say how many there are.
- **Each column** gives the columns a share of the room, a size, or the size of their content.
- A layer in a grid has fields for how many columns and rows it takes.

Values such as `repeat(auto-fit, …)` stay as they are, in a text field.

## Place a layer freely

A layer in auto layout follows the others. To place it freely, such as a badge at the corner of a card, select it and change **In the layout** to **Free**. Then
choose which edges it keeps to when the frame changes its size.

## Align several layers

Select two or more layers that have free places. The buttons at the top of the panel align their edges or centres, and spread them with the same space between.
