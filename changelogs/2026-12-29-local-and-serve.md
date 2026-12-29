# One way to run it, alone or with others

29 December 2026

`blooddesign local` is for you alone, without an account. `blooddesign serve` is for several people, who log in. Both now take the same options and have the same commands.

- `blooddesign local --data FOLDER` and `--env FILE` choose the designs and the settings. Settings can also be in `~/.config/blooddesign/local.env`.
- `blooddesign local --check` looks at the settings and starts nothing.
- `blooddesign local status` says which version runs, and how many designs it has.
- `blooddesign local install` makes a service that starts with the computer, on macOS and Linux.
- `blooddesign backup FILE --local` works while you draw.
- An option that does nothing is an error now, and no longer ignored.

**Good to know**: `blooddesign local` now takes `PORT` from the environment, as `serve` does. `--port` comes first. Accounts, invitations, mail and logins are only in `serve`.
