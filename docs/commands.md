# Commands

The program `blooddesign` runs blooddesign on your computer or a server, and works with designs from a terminal or a script. [Install it](install.md) first. `blooddesign help` shows all
commands and options.

## Run blooddesign

| Command | What it does |
|---|---|
| `blooddesign local` | Runs it on your computer, for you alone and without a login |
| `blooddesign serve` | Runs it for several people, who log in |
| `blooddesign local status` | Shows how the one that runs is doing. Also with `serve` |
| `blooddesign local install --write` | Starts it with the computer. Also with `serve` |
| `blooddesign local --check` | Looks at the settings and starts nothing. Also with `serve` |
| `blooddesign backup FILE` | Copies all data of `serve`, or with `--local` that of `local` |
| `blooddesign restore FILE` | Puts a backup into an empty folder |

Both `local` and `serve` take `--port`, `--data FOLDER` and `--env FILE`.

## Manage a server

| Command | What it does |
|---|---|
| `blooddesign serve init` | Asks for the settings and saves them |
| `blooddesign serve invite ADDRESS` | Makes a link for a new account |
| `blooddesign serve reset ADDRESS` | Makes a link for somebody who cannot log in |
| `blooddesign serve operator ADDRESS` | Lets somebody manage the server. `--off` ends that |
| `blooddesign serve block ADDRESS` | Keeps somebody out |
| `blooddesign serve unshare LINK` | Takes down a shared design |
| `blooddesign serve delete ADDRESS` | Deletes an account and the designs that only it has |
| `blooddesign serve copy-local` | Starts with a copy of the designs of `blooddesign local` |

## Work with designs

Log in once with the address of your blooddesign: `blooddesign login http://localhost:8080`. `DESIGN` is the address of a design or its id.

| Command | What it does |
|---|---|
| `blooddesign list` | Lists the designs |
| `blooddesign new NAME` | Makes a design |
| `blooddesign read DESIGN [NODE]` | Shows what is in it. `--html` gives the HTML |
| `blooddesign draw DESIGN [FILE]` | Draws HTML, from a file or from what is piped in |
| `blooddesign live DESIGN NAME [FILE]` | Makes a live frame from HTML with scripts |
| `blooddesign look DESIGN [NODE]` | Saves a picture. `-o FILE` names it |
| `blooddesign code DESIGN [NODE]` | Gives HTML, or with `--react` or `--godot` another format |
| `blooddesign skills [KIND]` | Lists the [library](skills.md) |
| `blooddesign skill NAME` | Shows a skill. `-o FOLDER` saves it as a file |
| `blooddesign from-code [FOLDER]` | Makes a design system [from your code](from-code.md) |

## Designs in Git

| Command | What it does |
|---|---|
| `blooddesign link DESIGN FOLDER` | [Keeps a design in a folder](git.md) |
| `blooddesign link FOLDER` | Makes a design from such a folder |
| `blooddesign sync [FOLDER]` | Brings the changes of both sides together. `--watch` goes on |
| `blooddesign check [FOLDER]` | [Says what is wrong](review.md#check) with the design in a folder |
| `blooddesign compare A B [FOLDER]` | [Says what changed](review.md#compare) between two commits |
| `blooddesign merge-file BASE OURS THEIRS` | Merges a file of a design by layers, for Git |

## In a script

Set `BLOODDESIGN_ADDRESS` and `BLOODDESIGN_KEY` in place of the login. Make the key on the home page, under **Settings**, **MCP and keys**.
