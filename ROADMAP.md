# Roadmap

As of 29 December 2026. The order is a proposal; real use decides.

## Next features

1. **Import from a code repository.** Today it is a task that people give to their own coding agent (Design systems, "From code").

## Smaller improvements

- Export for Unity UI Toolkit, next to Godot.
- The program for Windows without WSL.
- WebGL as the default of the canvas. Today it is a trial.

## Before version 1.0

- Tests with real keys of the AI providers. The tests use a stand-in model.
- Tests with real mail and Stripe accounts. The tests use stand-in servers.
- A faster start with a large database. The server checks all of it each time, which takes 11 to 26 seconds with 10 GB.
- A security review from outside. Blood and Bloodline are early versions, and nobody audited their cryptography. [SECURITY.md](SECURITY.md#open-points) has all open points.
- A trial of `blooddesign serve install` on a Mac. The one for systemd was tried on Debian.

## Done

- Editor with layers, auto layout, values, live frames, comments, versions and work together in real time
- One program for macOS and Linux that runs everything on your own computer, without a login
- `blooddesign serve`: the service for a team without a container, with settings that are checked before the start, operators, backups, mail over SMTP, and a service for systemd and launchd
- Phone, tablet and desktop versions of one frame
- Any AI model, MCP for coding agents, CLI, library of skills, looks and rules
- Workspaces, roles, plans, payments (optional), demo at `/try`
- Import from Figma, as a file, by paste and for agents, with copies linked to their components
- Import of web pages as people see them, from HTML files and ZIPs, also from Claude Design
- Cropping images on the canvas
- Motion between frames in Play: fade, slide, and layers that move from one place to the other
- Own typefaces: upload them once, and use them on the canvas, in pictures and in exported code
- Whole designs as a file, for another blooddesign, by hand and for agents
- Export as PNG, JPG, WebP, PDF, PowerPoint, HTML, React and Godot, and drawings as SVG
- Guide from a design to a build
- Options of a page: draw, compare, vote, choose. Whoever has the link of a design votes too, without an account
- Design systems with components, variants and editions, and a picture of each component in the Library
- Automatic versions, each 15 minutes while people work
- Shared links show a title and a picture of the design where they are pasted
- Measured how much one server takes: people, agents, memory and the start, see [How large a computer](HOSTING.md#how-large-a-computer)
- Lines, arrows and a pen, looks for a part of a text, several fills and shadows, blur and blend, copy of a style
