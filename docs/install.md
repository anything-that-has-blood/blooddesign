# Install on your computer

Run blooddesign on your own computer, for you alone. There is no account, and your designs stay in a folder on your computer.

## What you need

- macOS or Linux, on ARM or x86-64. On Windows, use WSL.
- Chrome or Chromium, for PNG, PDF and the previews of your designs. Everything else works without it.

## Install blooddesign

1. Open a terminal and run the installer:

```sh
curl -fsSL https://github.com/anything-that-has-blood/blooddesign/releases/latest/download/install.sh | sh
```

2. Start it:

```sh
blooddesign local
```

3. Open http://localhost:8080 in your browser.

To stop it, press Ctrl C in the terminal.

## Update

Run the installer again. It finds the version that you have and replaces it. Your designs stay as they are.

To see which version you have, run `blooddesign version`.

## Change the port or the folder

By default, blooddesign uses port 8080 and keeps your designs in `~/.local/share/blooddesign`. To change them:

```sh
blooddesign local --port 9000 --data ~/designs
```

## Start it with the computer

```sh
blooddesign local install --write
```

This makes a service for systemd on Linux, or for launchd on macOS. To see how it is doing, run `blooddesign local status`.

## Back up your designs

```sh
blooddesign backup designs.tar.gz --local
```

You can do this while you work. To put a backup into an empty folder, run `blooddesign restore designs.tar.gz --data FOLDER`.

## Open it on your phone

By default, only programs on your computer can reach blooddesign. To open it on your other devices, [use Tailscale](../HOSTING.md#from-your-other-devices-with-tailscale).

**Note:** `blooddesign local` has no login. Whoever can open its address can edit every design. For several people, [run it for a team](team.md).
