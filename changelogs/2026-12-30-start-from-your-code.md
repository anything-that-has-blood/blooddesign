# Start from your code

30 December 2026

One command makes a design system from the theme and the components of a project with React and Tailwind CSS 4.

![Colours and components that were read from a project, each with a picture and a checkbox](pictures/from-code.png)

```sh
cd my-app
blooddesign from-code
```

**New**

- `blooddesign from-code` reads the values of the theme, light and dark, and the components with their variants. In the page you choose what to bring in.
- Each component names its code, so the React code of a design uses your components.
- Run it again when the code has changed. The page shows only what changed, before and after, and you choose what to take over. What was changed by hand in the
  design system stays.
- `--list` shows what there is without a server, and `--yes` takes everything without asking.
- Agents know about it: ask yours to bring the components of your project to blooddesign.

![Four changes in the code, each before and after](pictures/from-code-changes.png)

**Fixed**

- The canvas counts `rem` from 16 px, as browsers and exports do. Before, a size in `rem` was smaller on the canvas than in the export. Designs that use `rem` look
  a little larger there now.
- Imports keep the initial value of a variable that CSS declares with `@property`.

**Good to know**: The command reads files and runs nothing. No source code leaves the computer. What depends on the running app comes in its usual state, and the
page says which components these are. [More about it](../docs/from-code.md)
