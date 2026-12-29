# One way to run it, alone or with others

29 December 2026

`blooddesign local` is for you alone, without an account. `blooddesign serve` is for several people, who log in. Both now take the same options and have the same commands.

- `blooddesign local --data FOLDER` and `--env FILE` choose the designs and the settings. Settings can also be in `~/.config/blooddesign/local.env`.
- `blooddesign local --check` looks at the settings and starts nothing.
- `blooddesign local status` says which version runs, and how many designs it has.
- `blooddesign local install` makes a service that starts with the computer, on macOS and Linux.
- `blooddesign backup FILE --local` works while you draw.
- An option that does nothing is an error now, and no longer ignored. That holds for every command, such as `blooddesign read DESIGN --htlm`, and so does an option without its value.
- After a forced stop, no server stays behind that keeps the port.
- When a cleaner removes parts of the unpacked program from the cache, the next start puts them back.
- `blooddesign tools` says when you are not logged in, and a command that comes too often says that you should wait.

**Good to know**: `blooddesign local` now takes `PORT` from the environment, as `serve` does. `--port` comes first. Accounts, invitations, mail and logins are only in `serve`.
