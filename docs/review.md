# Review a design in a pull request

A pull request that changes a [design in a folder](folder.md) can say what changed, show it, and fail when something is wrong. Two commands
do this. They need no server, no login and no browser. The first release that has them is **0.4.0**, the next one: 0.3.0 does not know them.

```sh
blooddesign check design
blooddesign compare main HEAD design -o review.html
```

## check

Names each problem with its file, its line and its layer, and ends with the exit code 1 when there is one:

```
screens/ticket.json, line 15: "Your ticket", color #ff0000: This colour is not in the design system. Use var(--accent).
screens/ticket.json, line 24: "Back" leads to the screen k3f9x-7, which is gone.
```

- Files that cannot be read, or that no page names, and ids that are there twice.
- Instances without their component, links to screens that are gone, and pictures that are missing. This also counts when they were gone already
  while the folder was written.
- Colours, typefaces and shadows outside of the design system. They are compared with `system.json`, which `blooddesign sync` writes. Without this
  file `check` says that it did not compare them, and that alone is no problem. When a design does not have to keep to its system, turn that
  off beside its values in the editor: then `sync` takes the file away.

## compare

Reads the design out of two commits with `git`, whatever is checked out, and writes what changed in Markdown: values, components, screens, pages
and typefaces. A changed value lists the screens that look different because of it, also when they use it through another value or a component.

`-o review.html` also makes a page with each screen before and after. It is one file with the pictures inside, and the browser of the reader draws it.

When a component [stands for a file of the repository](code.md) and changed, but the file did not, it says so: "Button changed in the design, and
`src/components/Button.tsx` did not." This is only a hint. It also says when there is no such file.

- It compares exactly these two commits. When `main` went on in between, take the commit where your branch began:
  `blooddesign compare "$(git merge-base main HEAD)" HEAD design`
- Live frames do not run in the page. They show as an empty box with their name.
- The page loads nothing from the internet, so pictures on other servers are missing, and a typeface that the computer does not have is replaced.
- What cannot be read is a problem and no difference. A screen in a broken file is not told as removed.

## A workflow for GitHub

1. Copy [`design-review.yml`](design-review.yml) to `.github/workflows/` in your repository.
2. When your design is not in `design/`, change `DESIGN` and `paths`.
3. Set `VERSION` to a release from 0.4.0 on, and `CHECKSUM` to the line of `blooddesign-linux-x86_64` in `SHA256SUMS` of
   [that release](https://github.com/anything-that-has-blood/blooddesign/releases).

For each pull request that changes the design, it writes the summary to the page of the run, keeps `review.html` there as an artifact, and fails
when `check` finds a problem.

A pull request can come from a stranger. For this reason the workflow runs on `pull_request`, has a token that only reads and no secrets, and writes
no comment. The program comes from a release and not from the pull request, and its checksum has to be right. In the summary and the page, names
from the design are only text. The page has a policy that allows no script except its own.

Elsewhere, such as on GitLab, run the same two commands on the merged commit. They need the history back to the commit to compare with.
