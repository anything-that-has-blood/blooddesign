# Review a design in a pull request

29 December 2026

When a design lies beside your code, a pull request can now say what changes in it, and show it.

![The page of a review: the changed value on top, and a screen before and after](pictures/design-review.png)

- `blooddesign compare main HEAD design -o review.html` names the changed screens, components and values in Markdown, and makes a page with each screen before and after. A changed value lists the screens that look different because of it.
- `blooddesign check design` fails when something is wrong: files that cannot be read, ids that are there twice, components, screens and pictures that are gone, and colours, typefaces and shadows outside of the design system. It names the file, the line and the closest value of the system.
- Both need no server, no login and no browser. The page is one file with its pictures inside, and runs nothing of the design.
- A folder now also has the values of its design system, in `system.json`. `blooddesign sync` keeps them up to date.
- [A workflow for GitHub](../docs/design-review.yml) runs both for each pull request, ready to copy. It only reads and has no secrets, so it is safe for pull requests from strangers. [How it works](../docs/review.md)

Known limits: live frames show as an empty box with their name. Typefaces that the computer does not have are replaced by others. The workflow needs release 0.3.0, the first one that has these commands.
