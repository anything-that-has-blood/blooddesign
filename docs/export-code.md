# Code

Take a design out as HTML, as React, or as a scene for Godot. The code has the same layout and the same values as the canvas.

## Copy the code of a layer

1. Select a layer.
2. In **Design**, go to **Export code** and click **Copy React**, **Copy HTML** or **Copy CSS**.

## Export a page

1. Select a frame.
2. Click **Export** in the menu of the design.
3. Choose **Web page (HTML)**, or **All pages, or some of them** to choose the frames and the format.

## What you get

| Format | What is in it |
|---|---|
| HTML | A complete page with its styles and pictures |
| React | A component and a CSS file |
| Scene for Godot | A scene for Godot 4 with real `Control` nodes, and its pictures |

- A frame with [phone and tablet versions](sizes.md) becomes one responsive page.
- [Values](values.md) become CSS variables.
- A component that [names its code](code.md) becomes that component in React, such as `<Button type="primary">`.

## Let your agent build it

For an app that you work on, the code of your own project is often the better place. Click **Build** to [give the design to your coding agent](agent.md#build-the-design-in-your-project).

## From a terminal

```sh
blooddesign code DESIGN NODE           # HTML
blooddesign code DESIGN NODE --react   # a React component
```
