# Start from your code

`blooddesign from-code` reads the theme and the components of a project and makes a design system of them. It works with React and Tailwind CSS 4.

```sh
cd my-app
blooddesign from-code          # choose in the page what to bring in
blooddesign from-code --list   # only show what there is; needs no server
blooddesign from-code --yes    # take everything without asking
```

In the page: **Design systems**, **New design system**, **From code**. It waits for the command and opens what it sent.

## What it reads

- **Values**: `@theme` and the variables of `:root` and `.dark` in the style sheets of the app, and in those that it imports from other packages of the
  repository. `rem` becomes pixels, with 16 px for each.
- **Components**: `.tsx` and `.jsx` files in folders named `ui` or `components`. When a repository has several apps, it reads the one with the most components and names the
  others. Give a folder to read another one.
- **Variants**: from `cva` and `tv`, from lists of classes such as `const tones = { quiet: "..." }`, and from properties that are on or off.
- **Links**: each component [names its code](code.md), so the React code of a design uses it.

The command only reads files. It does not run the app or a build, and changes no file. Only the values, the drawn components with their words, and the names and
paths of the components leave the computer, and no source code.

## What it cannot read

Classes are translated and not run, so the page says of each component how far it came:

| State | What it means |
|---|---|
| Components | Read whole. Those with colours of their own for dark mode (`dark:bg-...`) come without these; values with a dark side keep it. |
| Read in part | The look depends on something that only the running app knows, repeats an entry of a list, or has an unknown class or icon. You get the usual state. |
| Not read | The file has an error, with its line, or the component has no look of its own. |

Words are placeholders such as "Title" when the app fills them in. Projects without Tailwind CSS 4 cannot be read; for these, the page has a task for your coding agent.

## When the code changes

Run the command again. It compares with the last time and shows only what changed in the code, with each value and component before and after.

- What you take over goes into the design system, and what people changed there by hand stays. Where both changed the same property, the code wins, because you chose it.
- What you do not take over is asked again the next time.
- What was deleted in the code stays in the design system until you select it.
- Before each update, a version named "Before the changes from your code" is saved. The update is published, so that the designs that use the system can take it.
