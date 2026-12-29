# Designs in repositories, from the browser

29 December 2026

A design can now live in a repository at GitHub without a clone on your computer: connect it, work on a branch, and propose the changes as a pull request.

![A branch of a design, ready to be proposed](pictures/designs-in-repositories.png)

- **Repository** in the editor connects a design with a folder. GitHub says which repositories are yours, and only those can be chosen.
- **New branch** makes a copy of the design to work on. **Propose the changes** opens a pull request, which says in words and pictures what changed.
- What others push to the branch, or merge meanwhile, comes into the copy by layer and property. After the merge the design that follows the repository takes it in, and keeps what was there before as a version.
- Your name is in the commit only when you want that. The server keeps no token of GitHub.
- A server needs a GitHub App of its own for this. `node tools/github-app.mjs` makes it, see [HOSTING.md](../HOSTING.md#designs-in-repositories).

[How it works](../docs/github.md)

Known limits: only GitHub works from the browser. For others there is `blooddesign sync`.
