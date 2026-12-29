# Components that name their code

29 December 2026

A component in a design can now say which code it stands for: a component of a library such as Ant Design, or a file of your own project.

![A button picked in the editor, with the package, the name and the properties for each variant beside it](pictures/code-links.png)

- React code uses it: `<Button size="large" type="primary">Pay</Button>` with its import, in place of the layers. What a copy changes and the code cannot say stands in a comment above it.
- Set it once under **Code** in the inspector. All variants of a family share it, and each can have its own properties.
- Agents set it with `edit_nodes`, and see it when they read a design. A design system made with **From code** gets the links from your project.
- The link goes with the component: into design systems, `.blooddesign` files and folders in Git.
- In a pull request, `blooddesign compare` says when a button changed in the design and its file did not.

A component without a link gives the same code as before. [How it works](../docs/code.md)

Known limits: only the first words of a component go into the code, and what lies in a dialog or a card does not. Values are texts, `true` or `false`, so a property that needs a number or a function is for you to add.
