# <img src="web/public/icon.svg" height="28" alt=""> blooddesign

[![Checks](https://github.com/anything-that-has-blood/blooddesign/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/anything-that-has-blood/blooddesign/actions/workflows/check.yml)
[![Blood 0.0.25](https://img.shields.io/badge/Blood-0.0.25-b81937)](https://github.com/anomalyco/blood)
[![MIT licence](https://img.shields.io/badge/licence-MIT-blue)](LICENSE)

A design tool where you and any AI model work on the same canvas. Ask for a page, then move a layer, change a colour or edit the layout by hand. What an agent draws has the same layers that you draw.

### Use it now: [designyard.app](https://designyard.app)

**Designyard** is the official hosted blooddesign. There is nothing to install.

- **[Draw something](https://designyard.app/try)**: the real editor, without an account. What you draw stays in your browser.
- **[Connect your agent](https://designyard.app/try?connect)**: Claude Code, Codex or Cursor draws in the demo while you watch, also without an account.
- **[Log in](https://designyard.app)**: with an invitation, your team, your agents and your designs are in one place, without limits for now.

Or [run your own](#run-it), with one container.

[![The editor with two phone screens of a ferry app](docs/editor.png)](https://designyard.app/try)

## What it does

- **Any model**: Anthropic, OpenAI, Gemini, Mistral, OpenRouter, or a model on your own computer.
- **Your coding agent too**: Claude Code, Codex and Cursor read and draw designs over MCP.
- **From Figma**: import a `.fig` file, or copy in Figma and paste here. Agents can import, too.
- **Together**: live changes, comments, versions, shared links, and options to vote on.
- **Out again**: HTML, React, PNG, PDF, or a scene for Godot 4 with real `Control` nodes.
- **To somebody else's**: save designs as one file with all that they show, and import it in another blooddesign.
- **On your server**: one container, and all data in one folder. [Your own name, logo and colours](HOSTING.md#your-own-name-logo-and-colours) if you like.

What is new is in the [changelogs](changelogs/README.md), with pictures.

## Run it

To use it without a server of your own, go to [designyard.app](https://designyard.app).

```sh
docker run -d --name blooddesign -p 8080:8080 -v blooddesign:/app/data \
  -e ORIGIN=http://localhost:8080 -e SIGNUP_ALLOW='*' \
  ghcr.io/anything-that-has-blood/blooddesign:latest
```

Open http://localhost:8080. To try the editor without an account, open http://localhost:8080/try. [HOSTING.md](HOSTING.md) has the settings for a server on the internet.

### On your own computer, without a login

`blooddesign local` runs everything for you alone. There is no account, and agents need no key.

```sh
curl -fsSL https://github.com/anything-that-has-blood/blooddesign/releases/latest/download/install.sh | sh
blooddesign local
```

It is one program for macOS or Linux with everything in it, also the database. The same line updates it, and your designs stay.

Open http://localhost:8080, or name another port with `blooddesign local --port 9000`. Connect an agent with
`claude mcp add --transport http blooddesign http://localhost:8080/mcp`. [HOSTING.md](HOSTING.md#on-your-own-computer) has the details.

## The library

`server/shelf.blood` has the skills that every workspace gets: moves (work on what is there), pieces (things to design),
looks (values and style) and rules (hold for a whole design). People pick them in the Library panel or type `/` in the
chat. Agents get them with `list_skills` and `get_skill`, or as MCP prompts. The command `blooddesign skill NAME -o FOLDER`
saves one as a `SKILL.md`. A workspace adds its own on the same shelf, also from a `SKILL.md`. All looks share the names of
their values, so a design that uses these names changes its look at once.

## Work on it

It is written in [Blood](https://blood-lang.org) on [Bloodline](https://github.com/anything-that-has-blood/bloodline), with a page in TypeScript and Solid.

| Folder | What |
|---|---|
| `engine/` | The design itself: nodes, changes, undo, import and export. Runs in the server and, as WebAssembly, in the page |
| `server/` | Accounts, workspaces, live changes, plans, and the MCP server |
| `worker/` | Talks to models and takes pictures of designs |
| `web/` | The page |
| `cli/` | The command `blooddesign`, for terminals and scripts |
| `deploy/` | The image |

`sh tools/dev.sh` runs everything on your computer, `sh tools/check.sh` checks and tests it, and `sh tools/build.sh` builds a release into `release/`. [CLAUDE.md](CLAUDE.md) explains how the parts fit together, for people and agents. What comes next is in [ROADMAP.md](ROADMAP.md).

## Status

Blood and Bloodline are early versions, and nobody audited their cryptography. Keep this in mind before you put secrets of other people on your server.

## Licence

[MIT](LICENSE). The works of others keep [their own licences](THIRD_PARTY.md).
