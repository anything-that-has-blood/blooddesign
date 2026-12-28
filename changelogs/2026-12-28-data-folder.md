# A safer data folder

28 December 2026

For whoever runs a server of their own.

- Only one server at a time can use a data folder. A second one says who has it, and ends. Before, changes could get lost.
- Before a new version changes the tables of the database, it makes a copy in `backups/`, and keeps the last three.
- A version that is older than the data does not start, and says so.
- When settings belong together and one is missing, the log says at the start which one, and what does not work without it.
- [HOSTING.md](../HOSTING.md) has examples for Caddy, nginx, Cloudflare Tunnel and Tailscale, and numbers for how large a computer you need.
