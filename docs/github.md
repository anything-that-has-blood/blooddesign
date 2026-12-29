# Designs in a repository, from the browser

A design can live in a folder of a repository at GitHub, beside the code. Developers and their agents work on the files, and you work on the canvas.
Whoever has a clone on their computer can use [`blooddesign sync`](folder.md) instead: both read and write the same folder.

The server needs a GitHub App for this, see [HOSTING.md](../HOSTING.md#designs-in-repositories).

## Connect

Somebody who manages the workspace opens the design and presses **Repository**.

1. Choose at GitHub which repositories the App may use.
2. Log in at GitHub once, to show which of them are yours. Only repositories that you may write to can be connected.
3. Choose the repository, the folder and the branch that the design follows.

A new folder gets the design with the first pull request. When the folder has a design already, connect an empty design with it: it shows what is
in the repository.

## Work on a branch

**New branch** makes a copy of the design to work on, alone or with others. **Propose the changes** writes the folder on a branch of that name and
opens a pull request, with what changed in words and pictures. Propose again to add to it. Your own words in its text stay.

The commit is by the App. Your name and address go into it only when you tick that, because everybody who can read the repository sees them.

When others push to the branch, or to the branch that it goes to, their changes come into the copy by layer and property. When both sides changed the
same, the page shows both and you choose. After the merge the design that
follows the repository takes it in, and keeps a version of what was there before.

## What it does not do

- It never pushes to the branch that the design follows, and never forces a branch. What you draw in the followed design itself reaches the
  repository only with the next branch that somebody proposes.
- It keeps no token. The worker makes one for a single repository and ends it when the work is done. When somebody takes the repository away
  from the App, the connection ends and the design stays.
- Pictures for pull requests lie on a branch of their own, `blooddesign-pictures`. You can delete it.
- GitLab and others work with `blooddesign sync`, not from the browser.
