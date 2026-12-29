# Designs in Git

28 December 2026

A design can now lie beside your code, as a folder of text files, and go through branches and pull requests like the code.

- `blooddesign link DESIGN design/` writes a design to a folder: one file for each screen and component, the values, and the pictures. A small change in the design is a small difference in Git.
- `blooddesign sync --watch` keeps both in step while people work. What somebody draws changes the files, and what a person or an agent changes in the files shows on the canvas. `git switch` shows the design of the other branch.
- After a clone, `blooddesign link design/` makes a design of your own from the folder.
- `blooddesign merge-file` lets Git merge designs by layer and property instead of by line. Two people can work on the same screen, and only a real conflict stops the merge.
- When both sides changed the same, `sync` changes nothing and names it. A version of the design stays from before each run of changes from a folder.
- Beside the name of an open design, a small line shows the folder and the branch.

It works with any Git, on GitHub, GitLab or nowhere, and blooddesign needs no account there. Comments, versions and names of people never go into the folder, and uploaded typefaces only with `--fonts`.

Known limits: GitHub merges by line in the browser. When it reports a conflict, merge on your computer.
