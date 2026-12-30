# Designs in Git

Keep a design in your repository as a folder of text files, one for each screen. It then has the same branches, history and reviews as your code.

This works with any Git host. To connect a design with GitHub from the browser, without a clone, see [Work with GitHub](github.md).

## Before you begin

Log in once with the address of your blooddesign:

```sh
blooddesign login http://localhost:8080
```

With `blooddesign local`, it asks for no key.

## Link a design to a folder

1. In your repository, write the design to a folder:

```sh
blooddesign link DESIGN design/
```

`DESIGN` is the address of the design or its id.

2. Keep both in step while you work:

```sh
blooddesign sync --watch
```

3. Commit the folder with your code.

What somebody draws changes the files, and what somebody changes in the files shows on the canvas. When you run `git switch`, the canvas shows the design of the other branch.

## Open a design after a clone

```sh
blooddesign link design/
```

This makes a design of your own from the folder. To work on two branches at the same time, use two worktrees, each with a design of its own.

## Resolve conflicts

When the folder and the design changed the same property, `sync` changes nothing and waits. Open the design: the page shows both sides, with a picture of each. Choose
**Keep ours** or **Take theirs**, and `sync` goes on.

To decide for all conflicts at once, run `blooddesign sync --take folder` or `blooddesign sync --take design`.

## Let Git merge designs

Git can merge two branches of a design by layer instead of by line. Each person runs this once in the repository:

```sh
git config merge.blooddesign.driver 'blooddesign merge-file %O %A %B %P'
```

## Good to know

- `sync` asks before a folder takes more than half of the layers away, and saves a version of the design before it takes changes from the folder.
- Typefaces that you uploaded stay out of the folder, because many licences do not allow you to pass them on. `--fonts` includes them.
- [Files of a design folder](folder.md) describes the format.
- [Review in a pull request](review.md) shows how to check and compare designs in your CI.
