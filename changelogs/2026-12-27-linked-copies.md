# Copies from Figma stay linked

27 December 2026

When you import a Figma file, copies of a component now stay linked to it. Change the component, and all its copies follow.

![Two ferry tickets whose buttons both got new corners from one change of their component](pictures/linked-copies.png)

- Each copy keeps what is different in it: its words, pictures, colours and sizes, and the layers that it hides or shows. This also holds for components inside of components.
- When a component is on a page that you did not choose, it comes along on a page called **Components**, where you can change it.
- What you paste from Figma is linked when you copied the component, too.
- A few copies do not fit their component any more, for example because a slot has other layers. They come in as plain layers, as before, and look the same.

## For agents

- `import_figma` says how many copies are linked to the components that came in.
- An instance can change what is in a component inside of its component: `<set target="INNER-ID" key="CHILD-ID/text" value="New words">`.
