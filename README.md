# <img src="web/public/icon.svg" height="28" alt=""> blooddesign

[![Checks](https://github.com/anything-that-has-blood/blooddesign/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/anything-that-has-blood/blooddesign/actions/workflows/check.yml)
[![Blood 0.0.26](https://img.shields.io/badge/Blood-0.0.26-b81937)](https://github.com/anomalyco/blood)
[![MIT licence](https://img.shields.io/badge/licence-MIT-blue)](LICENSE)

A design tool where you and any AI model work on the same canvas. Ask for a page, then move a layer, change a colour or edit the layout by hand. What an agent draws has the same layers that you draw.

### Use it now: [designyard.app](https://designyard.app)

**Designyard** is the official hosted blooddesign. There is nothing to install.

- **[Draw something](https://designyard.app/try)**: the real editor, without an account. What you draw stays in your browser.
- **[Connect your agent](https://designyard.app/try?connect)**: Claude Code, Codex or Cursor draws in the demo while you watch, also without an account.
- **[Log in](https://designyard.app)**: with an invitation, your team, your agents and your designs are in one place, without limits for now.

Or [run it yourself](#run-it): one program on your own computer, or one container on a server.

[![The editor with two phone screens of a ferry app](docs/editor.png)](https://designyard.app/try)

## What it does

**Design**

- **A full editor**: layers, auto layout, a pen, lines and arrows, several fills and shadows, blur and blend, and image cropping.
- **Phone, tablet and desktop**: versions of one frame that share its layers and keep only their differences.
- **Components and design systems**: variants, shared values for colours and sizes, and looks that restyle a design at once.
- **Your own typefaces**: upload them once, and use them on the canvas, in pictures and in exported code.
- **Checks**: find text with too little contrast, text that does not fit and uneven spacing, and [correct them with one click](docs/checks.md).
- **Play**: click through linked screens, with fades, slides and layers that move from one screen to the next. A line shows where to tap.

**With agents and people**

- **Any model**: Anthropic, OpenAI, Gemini, Mistral, OpenRouter, or a model on your own computer.
- **Your coding agent too**: Claude Code, Codex and Cursor read and draw designs over MCP, and you see where they work.
- **Together**: live changes and cursors, comments, versions, shared links, and options to vote on.

**In and out**

- **From Figma**: import a `.fig` file, or copy in Figma and paste here. Copies stay linked to their components.
- **From the web**: open HTML and ZIP exports, also from Claude Design. Each page or slide becomes a frame with layers.
- **To code**: HTML with `@media` rules for each size, React, or a scene for Godot 4 with real `Control` nodes. A component can
  [name its code](docs/code.md), such as `Button` of Ant Design or a file of yours, and React uses that one.
- **To pictures**: PNG, JPG, WebP and PDF, and drawings as SVG.
- **To PowerPoint**: a slide for each frame, with texts and shapes that people can edit.
- **To another blooddesign**: one or more designs as a `.blooddesign` file, with their pictures, typefaces and design system.

What is new is in the [changelogs](changelogs/README.md), with pictures.

## Run it

### On your own computer

```sh
curl -fsSL https://github.com/anything-that-has-blood/blooddesign/releases/latest/download/install.sh | sh
blooddesign local
```

Open http://localhost:8080. There is no account, and agents need no key:

```sh
claude mcp add --transport http blooddesign http://localhost:8080/mcp
```

It is one program with everything in it: the server, the page and a SQLite database. It runs on macOS and Linux, on ARM and x86-64,
and on Windows in WSL. PNG, PDF and previews need Chrome or Chromium on the computer.

- **Update**: run the first line again. It finds the blooddesign that you have, wherever it is on your `PATH`, and replaces it. Your designs are in `~/.local/share/blooddesign` and stay as they are.
- **Another port or folder**: `blooddesign local --port 9000 --data ~/designs`.
- **Start it with the computer**: `blooddesign local install --write`. `blooddesign local status` says how it is doing.
- **Backup**: `blooddesign backup designs.tar.gz --local`, also while it runs.
- **From your other devices**: [with Tailscale](HOSTING.md#from-your-other-devices-with-tailscale).

### On a server, for a team

```sh
docker run -d --name blooddesign -p 8080:8080 -v blooddesign:/app/data \
  -e ORIGIN=http://localhost:8080 -e SIGNUP_ALLOW='*' \
  ghcr.io/anything-that-has-blood/blooddesign:latest
```

Open http://localhost:8080 and make an account, or try the editor without one at http://localhost:8080/try. All data is in one folder.

The one program does the same without a container:

```sh
blooddesign serve init      # asks for the address, who may come in, mail and logins
blooddesign serve           # shows a link for the first account
```

[HOSTING.md](HOSTING.md#without-a-container) says how it starts with the computer, and how to back it up and take the designs of `blooddesign local` along.
[HOSTING.md](HOSTING.md) has the settings for a server on the internet, and for [your own name, logo and colours](HOSTING.md#your-own-name-logo-and-colours).

### From a terminal

The same program works on the designs of any blooddesign. Log in once with its address:

```sh
blooddesign login http://localhost:8080
blooddesign new "Ferry app"
blooddesign draw DESIGN page.html
blooddesign look DESIGN -o page.png
```

`blooddesign help` lists all commands.

### From the components you have

In the folder of a project with React and Tailwind CSS 4, this makes a design system from its theme and its components:

```sh
blooddesign from-code
```

You choose in the page what to bring in. Run it again later, and it shows what changed in the code. [docs/from-code.md](docs/from-code.md) says what it can read.

### Beside your code, in Git

A design can lie in your repository as a folder of text files, one for each screen. It works with any Git, and blooddesign needs no account there:

```sh
blooddesign link DESIGN design/    # write a design to a folder
blooddesign sync --watch           # keep both in step while people work
```

- What somebody draws changes the files, and what somebody changes in the files shows on the canvas. `git switch` shows the design of the other branch.
- After a clone, `blooddesign link design/` makes a design of your own from the folder. For two branches at the same time, use two worktrees, each with a design of its own.
- `sync` never guesses. When both sides changed the same, it changes nothing, names it and waits. The page of the design shows both sides with a picture of each: keep ours or take theirs, and `sync` goes on. `--take folder` or `--take design` decides for all at once.
- It asks before a folder takes more than half of the layers away, and a version of the design stays from before each run of changes from a folder.
- Typefaces that you uploaded stay out of the folder, because many licences forbid to pass them on. `--fonts` includes them.
- Without a clone, in the browser: connect a design with a repository at GitHub, work on a branch, and propose it as a pull request. A server needs a GitHub App for this, see [docs/github.md](docs/github.md).
- To let Git merge designs by layer, each person runs this once in the repository: `git config merge.blooddesign.driver 'blooddesign merge-file %O %A %B %P'`

[docs/folder.md](docs/folder.md) describes the files.

A pull request can show what changes in the design. Both commands need no server, and [a workflow for GitHub](docs/review.md) runs them:

```sh
blooddesign check design/                              # fails when something is missing or outside of the design system
blooddesign compare main HEAD design/ -o review.html   # what changed, and each screen before and after
```

## The library

`server/shelf.blood` has the skills that every workspace gets: moves (work on what is there), pieces (things to design),
looks (values and style) and rules (hold for a whole design). People pick them in the Library panel or type `/` in the
chat. Agents get them with `list_skills` and `get_skill`, or as MCP prompts. The command `blooddesign skill NAME -o FOLDER`
saves one as a `SKILL.md`. `get_principles` gives agents the design
principles to keep to, in a design and in code; a rule of the workspace named “Design principles” replaces them. A workspace adds its own on the same shelf, also from a `SKILL.md`. All looks share the names of
their values, so a design that uses these names changes its look at once.

## Work on it

It is written in [Blood](https://blood-lang.org) on [Bloodline](https://github.com/anything-that-has-blood/bloodline), with a page in TypeScript and Solid.

| Folder | What |
|---|---|
| `engine/` | The design itself: nodes, changes, undo, import and export. Runs in the server and, as WebAssembly, in the page |
| `server/` | Accounts, workspaces, live changes, plans, and the MCP server |
| `worker/` | Talks to models and takes pictures of designs |
| `painter/` | Draws the canvas with WebGL |
| `reader/` | Reads Figma files, as WebAssembly in the page |
| `web/` | The page |
| `cli/` | The program `blooddesign`: runs everything on your computer, and works on designs from a terminal |
| `deploy/` | The image |
| `tools/` | Scripts that build, check, try and release |

`sh tools/dev.sh` runs everything on your computer, `sh tools/check.sh` checks and tests it, `sh tools/build.sh` builds the image's parts into `release/`, and `sh tools/release.sh` makes the one-file programs in `dist/`. [CLAUDE.md](CLAUDE.md) explains how the parts fit together, for people and agents. What comes next is in [ROADMAP.md](ROADMAP.md).

## Status

Blood and Bloodline are early versions, and nobody audited their cryptography. Keep this in mind before you put secrets of other people on your server.
[SECURITY.md](SECURITY.md) lists what could go wrong, what stands against it, and what is still open.

## Licence

[MIT](LICENSE). The works of others keep [their own licences](THIRD_PARTY.md).
