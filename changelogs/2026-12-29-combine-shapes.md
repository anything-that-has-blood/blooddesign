# Combine shapes, and set up grids

29 December 2026

## Shapes

Boxes, ovals and drawings can become one drawing.

- Select two shapes or more. The panel on the right has **Union**, **Subtract**, **Intersect** and **Exclude**, and so has the
  menu of a right click. The keys are Ctrl Alt and U, S, I or X.
- The result looks like the shape at the back. Subtract keeps that one, without the others.
- Curves stay curves with few points. A double click shows them, to go on editing.
- Agents do the same with `combine_shapes`.

## Grids

The layout **Grid** has fields for what was CSS to type before.

- **Columns** and **Rows** say how many there are. **Each column** gives each a share of the room, a size, or the size of its
  content.
- The gap across and the gap down are separate, and so is the alignment in each cell.
- A layer in a grid has fields for how many columns and rows it takes.

**Good to know**: The shapes themselves are gone after they were combined. Undo brings them back. Frames with layers in them, texts
and images cannot be combined. Values such as `repeat(auto-fit, ...)` stay as they are, in a text field.
