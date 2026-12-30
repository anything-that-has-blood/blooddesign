# Run your own server

There are two ways: the image, which has everything in one container, or the [one program](#without-a-container) without one. Both run
the same service with the same settings. Read [what protects it](SECURITY.md) before you open it to the internet.

The image has the server, the page, the workers and Chromium. It is for Linux on x86-64.

```sh
docker run -d --name blooddesign --restart unless-stopped \
  -p 8080:8080 -v blooddesign:/app/data \
  -e ORIGIN=https://design.example.com \
  -e PROXY=forwarded \
  ghcr.io/anything-that-has-blood/blooddesign:latest
```

`docker logs blooddesign` shows a link for [the first account](#the-first-account). Commands go into the container:
`docker exec blooddesign ./blooddesign serve status`.

Put a [proxy with TLS](#a-proxy-with-tls) in front of port 8080. Each push to `main` also has an image with the hash of the commit as its tag: use
one of these to stay on a version.

## Without a container

`blooddesign serve` runs the same service from the [one program](#on-your-own-computer) of a release, on macOS or Linux:

```sh
curl -fsSL https://github.com/anything-that-has-blood/blooddesign/releases/latest/download/install.sh | sh
blooddesign serve init       # asks for the address, who may come in, mail and logins, and writes the settings
blooddesign serve --check    # shows what is on and off, and what is wrong
blooddesign serve
```

It listens on `127.0.0.1:8080`, so that only a [proxy](#a-proxy-with-tls) on the same computer reaches it. `--address` and `--port`
change that. It needs no rights of its own and refuses to run as root. Data is in `~/.local/share/blooddesign-serve`, which only its user
can read, or where `--data` says. Pictures need [Chrome or Chromium](#pictures) on the computer.

### Start it with the computer

`blooddesign serve install` shows the file for systemd, or on a Mac for launchd. With `--write` it puts the file where it belongs, and starts nothing.

**Linux with systemd**: put the program where every user can run it. As root, the commands of `serve` are about this service of the system:
its settings are in `/etc/blooddesign/serve.env`, and its data is in `/var/lib/blooddesign`.

```sh
sudo install -m 755 ~/.local/bin/blooddesign /usr/local/bin/blooddesign
sudo blooddesign serve init
sudo blooddesign serve install --write
sudo systemctl daemon-reload && sudo systemctl enable --now blooddesign
journalctl -u blooddesign     # has the link for the first account
```

systemd gives it a user of its own without a login and without a home, which reaches only these data and `/var/cache/blooddesign`. It gets the
settings as a credential, so that only root can read the file, which needs systemd 247 or later. After a failure it starts again. `systemd-analyze security blooddesign` shows what it may not do.

**macOS**: `blooddesign serve install --write` makes a LaunchAgent, which runs while you are logged in. The log is `~/Library/Logs/blooddesign.log`.

### Update it

1. Make a [backup](#backups).
2. Replace the program: run `install.sh` again, or pull the image. With systemd, copy it to `/usr/local/bin` as above.
3. Start the service again. `blooddesign serve status` says when an older version still runs.

A stop takes some seconds. All changes are written by then, because each one is kept before anybody else sees it. An agent that works is cut
off: its chat says so after the start, and it goes on when somebody asks it.

### Take the designs of `blooddesign local` along

```sh
blooddesign serve copy-local     # stop blooddesign local first
blooddesign serve
```

This copies the designs, versions, comments and model keys of `blooddesign local` on the same computer into the empty data folder of `serve`. The
first account then owns them. `--from FOLDER` names another folder, such as `--from ~/.local/share/blooddesign` with `sudo`. The original stays,
so the way back is to run `blooddesign local` again, without what was done since. Agents need a key now, from "MCP and keys".

## The first account

As long as nobody has an account, the server shows a link in its log at each start. It works once, for a day, and makes the first account. That
one is an operator: it runs the service. When there are accounts already, such as from an earlier version, name one with
`blooddesign serve operator ADDRESS`.

Operators have the tab "This server" in their settings. The same commands work in a terminal of the computer, while the service runs:

| Command | What |
|---|---|
| `blooddesign serve status` | Accounts, storage, runs, jobs, and what happened: mails that did not arrive, and what operators did |
| `blooddesign serve invite ADDRESS` | Makes a link for a new account, for two weeks. It works without mail |
| `blooddesign serve reset ADDRESS` | Makes a link for somebody who cannot log in. Only here, not on the page |
| `blooddesign serve operator ADDRESS` | Makes somebody an operator. `--off` ends that |
| `blooddesign serve block ADDRESS` | Logs somebody out everywhere, ends the keys of their agents, and keeps them out. `--off` lets them in again |
| `blooddesign serve unshare LINK` | Takes down a shared link. The design stays |
| `blooddesign serve delete ADDRESS` | Deletes an account with its data, see [Data of a person](#data-of-a-person). Only here, not on the page |

They need the same `--env` or `--data` as the start. Operators see names, addresses and numbers. They see no names and no contents of designs, unless
they are members of the workspace. Whoever controls the computer can read everything on it: nothing in the database is sealed but the keys of models.

## Settings

They come from the options of the command, then from the environment, then from the file `~/.config/blooddesign/serve.env`, or the one
that `--env FILE` names. The first that has a setting counts. A change counts from the next start on.

- **The file** has a `NAME=value` in each line, quotes around a value where they help, and `#` for comments. It is only read, never
  run, and nothing in it is filled in. A name that does not exist is an error, with the name that you may have meant.
- **Before the start** all settings are checked. What cannot work stops the start. What only leaves something out is said, such as a
  `RESEND_KEY` without `MAIL_FROM`. `blooddesign serve --check` does only this. It shows no secrets, and ends with 1 when nothing would start.
- **Secrets in files**: `SECRET`, `SMTP`, `RESEND_KEY`, `GOOGLE_SECRET`, `GITHUB_SECRET`, `HOUSE_MODEL`, `STRIPE_KEY` and `STRIPE_WEBHOOK_SECRET`
  can be in a file of their own, as Docker secrets are: `STRIPE_KEY_FILE=/run/secrets/stripe`.
- **Who gets what**: the server and the workers get only the settings that they need, and Chrome gets none.

| Variable | What |
|---|---|
| `ORIGIN` | Where visitors reach it, without a slash at the end. All links are built from it |
| `SIGNUP_ALLOW` | Who may make an account without an invitation: `*` for everyone, or addresses and `@domains` with commas between them. Empty: only people who were invited. Without `*`, the page says that it is invite only |
| `GUESTS` | How many visitors without an account may have a design here at the same time, so that their own agent can draw in `/try`. Empty: nobody, and `/try` stays in the browser |
| `HOUSE_MODEL` | A model for everyone: `kind\|name\|address\|key\|model\|vision`. Without it, each workspace adds its own |
| `LOCAL_MODELS=1` | Lets workspaces use models on private addresses, such as Ollama |
| `CHAT_WORKERS` | How many agents work at once. 2 when it is not set |
| `PROXY` | What is in front: `cloudflare`, `forwarded` for all others, or `none`. See [A proxy with TLS](#a-proxy-with-tls) |
| `MAIL_FROM` | The sender of links to log in and of invitations, such as `blooddesign <hello@example.com>` |
| `SMTP` | A [mail server](#mail), such as `smtps://user:password@mail.example.com` |
| `SMTP_CA` | A file with the certificate of your own authority, when that signed the one of the mail server. One that signed itself is refused |
| `RESEND_KEY` | Sends mail with [Resend](https://resend.com) instead |
| `GOOGLE_ID`, `GOOGLE_SECRET` | Lets people log in with Google. `ORIGIN` must start with `https://`, or be on `http://localhost` |
| `GITHUB_ID`, `GITHUB_SECRET` | Lets people log in with GitHub, with the same rule for `ORIGIN` |
| `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_CLIENT`, `GITHUB_APP_SECRET`, `GITHUB_APP_HOOK`, `GITHUB_APP_KEY` | Lets designs live in repositories at GitHub, see [Designs in repositories](#designs-in-repositories) |
| `UMAMI_SITE` | The id of a website in [Umami](https://umami.is), which then counts how people use the app, see below |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Sends traces, metrics and logs to an OpenTelemetry collector, see [Telemetry](#telemetry). Empty: nothing is sent |
| `ADDRESS`, `PORT` | Where it listens. `127.0.0.1` and `8080` when they are not set, and `0.0.0.0` in the container |
| `DATA` | The folder with all data |
| `LIMIT_DESIGNS`, `LIMIT_PEOPLE`, `LIMIT_STORAGE_MB` | What each workspace may have, when you sell no plans. Empty: no limit |
| `LIMIT_RUNS` | How many runs with `HOUSE_MODEL` each workspace has in a month |
| `LOG_REQUESTS=0` | Leaves requests that went well out of the log |
| `CHROME_BIN` | A Chrome or Chromium that is not found by itself |
| `CHROME` | The `host:port` of a Chrome that already runs with a debugging port. Then none is started |
| `CHROME_SANDBOX=0` | Starts Chrome without its sandbox. The container does, because Chrome cannot make one there |
| `SECRET` | Seals the kept model keys. Made and kept in the data folder when it is not set |

An entry with an `@domain` in `SIGNUP_ALLOW` works only with a login without a password.

## Designs in repositories

People can connect a design with a folder in a repository at GitHub, work on a branch in the browser and propose it as a pull request. For this
your server needs a GitHub App of its own. A script makes it, on your computer with Node:

```sh
ORIGIN=https://design.example.com node tools/github-app.mjs --org your-organization
```

It opens a page that leads to GitHub, and writes the six settings into `github-app.env`. That file has the private key of the App: keep it out
of Git. Put its lines into the settings file of `blooddesign serve`, or give it to the container with `--env-file github-app.env`. Without `--org` the App belongs to your own account.

The App can read and write files and pull requests, only in repositories that somebody chose for it. The worker makes a token for one
repository when it needs one, and ends it right after. Tokens are never kept, and the ones of people only answer which repositories are theirs.
[How it works for people](docs/github.md)

## A proxy with TLS

The server speaks HTTP only, and browsers keep a login only with HTTPS, except on `localhost`. Let the proxy reach port 8080, and
nobody else: in the command above, `-p 127.0.0.1:8080:8080` opens it for this computer only.

There is no HTTPS of its own, and none is planned: nobody audited the cryptography of Blood, and a proxy also renews certificates and
holds the ports 80 and 443, for which the service has no rights.

The limits for each visitor need their address, which only the proxy knows. `PROXY` says where to look: with `cloudflare` in `cf-connecting-ip`, and with
`forwarded` at the last address in `x-forwarded-for`, which the proxy has to set itself. With `none`, all visitors count as one. When `PROXY` is not
set, both are read, so a visitor can choose an address that the proxy lets through.
Changes come as a stream, which the proxy must not hold back, and a Figma file can have 41 MB on its way.

**Caddy** gets the certificate by itself. With `PROXY=forwarded`:

```
design.example.com {
  reverse_proxy 127.0.0.1:8080
}
```

**nginx**, with a certificate that you have and `PROXY=forwarded`:

```nginx
server {
  listen 443 ssl;
  server_name design.example.com;
  ssl_certificate /etc/ssl/design.example.com.pem;
  ssl_certificate_key /etc/ssl/design.example.com.key;
  client_max_body_size 45m;
  location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_buffering off;
    proxy_read_timeout 1h;
  }
}
```

**Cloudflare Tunnel** needs no open port: make a tunnel with the service `http://127.0.0.1:8080`, and set `PROXY=cloudflare`.

**Tailscale** is for people in your tailnet: `tailscale serve --bg --https=443 http://127.0.0.1:8080`, with
`ORIGIN=https://my-computer.my-tailnet.ts.net` and `PROXY=forwarded`.

## Mail

Links to log in and invitations go out over a mail server of yours, or with Resend. Without either, people have passwords, and you pass
invitations on by hand.

```sh
SMTP=smtps://user:password@mail.example.com
MAIL_FROM="blooddesign <hello@example.com>"
```

- `smtps://` is encrypted from the start, on port 465. `smtp://` begins on port 587 and needs `STARTTLS` there. Another port goes behind the name.
- A character such as `@`, `:` or `/` in the user or the password is written as `%40`, `%3A` or `%2F`.
- The mail server has to know **TLS 1.3**, which is all that Blood speaks. A mail server may be without encryption only when `SMTP` names it
  `localhost`, or by the numbers of an address in your own network. The password then goes only to `localhost`.
- `blooddesign serve --check --mail you@example.com` sends one mail and says what went wrong.
- A mail that is not taken is tried again after 1, 5 and 30 minutes and after 2 hours. `serve status` and the page "This server" show it.

## Pictures

Chrome or Chromium takes pictures of designs. The service starts it when somebody needs the first one, with its sandbox, and begins a new one after 500
pictures. It takes 130 MB or more. The service speaks to it over pipes, so no port is open for other users of the computer.

Without Chrome, everything else works. These are missing:

- Export as PNG, JPG, WebP and PDF. PowerPoint, HTML, React, Godot, SVG and `.blooddesign` files still work, because the browser of the person or the server makes them.
- `look`, with which an agent sees what it drew.
- The picture of a shared link where somebody pastes it.

`blooddesign serve --check` opens a page in Chrome and says when that does not work. Nothing is downloaded without you:

- **Debian**: `sudo apt install chromium fonts-noto`. The other fonts are for scripts that a design has no typeface for.
- **Fedora**: `sudo dnf install chromium google-noto-fonts-all`
- **Ubuntu**: its `chromium` is a snap, which a service cannot start. Install [Google Chrome](https://www.google.com/chrome/) as a `.deb`. Ubuntu lets only
  programs that it knows make a sandbox, and that one is among them.
- **Elsewhere**: `CHROME_BIN` names the program. Without it, the service takes Google Chrome, or else Chromium. `CHROME=host:port` uses a Chrome on another computer, whose port only this service may reach.
- **In a container** Chrome cannot make a sandbox, so the image turns it off with `CHROME_SANDBOX=0`. The container is the wall there. Do not set it elsewhere.

## Telemetry

The server sends traces, metrics and logs over OTLP/HTTP to any collector that supports OpenTelemetry. It is off until
`OTEL_EXPORTER_OTLP_ENDPOINT` has an address, such as `http://collector:4318`. The other
[standard variables](https://anything-that-has-blood.github.io/bloodline/tracing#configuration) work too, for example
`OTEL_EXPORTER_OTLP_HEADERS` for a key and `OTEL_TRACES_SAMPLER_ARG=0.1` to record a tenth of the requests.

- **Traces** have the route of a request, such as `GET /api/files/{f}`, its status and its SQL statements without their parameters.
- **Metrics** count and time requests and statements.
- **Logs** are the lines that the server also writes to stderr, linked to their trace.

Addresses are shortened before they are recorded, because they can hold the secret of a link. The answer to each request has its
trace id in `x-trace-id`. The workers send nothing yet.

## On your own computer

```sh
curl -fsSL https://github.com/anything-that-has-blood/blooddesign/releases/latest/download/install.sh | sh
blooddesign local
```

`blooddesign local` starts the server, the workers and Chrome without a container, and Ctrl-C stops them. The program is one
file for macOS or Linux, on ARM or x86-64. You can also take it from the [releases](https://github.com/anything-that-has-blood/blooddesign/releases)
yourself, or build it with `sh tools/build.sh`, which makes `bin/blooddesign`. `--port` takes another port than `8080`.

- **No login**: every request belongs to one user, who has a workspace from the start. The API and `/mcp` need no key.
- **Only this computer**: the server listens on `127.0.0.1`. It refuses a request with another `Host`, and one that another
  website sends, with status 403. Any program that runs on the computer can read and change the designs.
- **Names**: others see each of your devices by its kind, such as Mac or iPhone, and each agent by the name that it gives when it connects.
- **Program**: the first start of a version unpacks the server and the page into `~/.cache/blooddesign`, about 40 MB, and removes those of versions that no longer run.
- **Data**: designs are in a SQLite database in `~/.local/share/blooddesign`, or in the folder that `--data` or `DATA` names.
- **Pictures**: PNG, PDF and previews need Chrome or Chromium. `CHROME_BIN` names one that is not found by itself.
- **Not there**: accounts, invitations, mail, Google, GitHub and payments. There is no Share either, because
  whoever reaches it can open every design. For other people, run [`blooddesign serve`](#without-a-container).

`local` and `serve` are one program with the same options and commands:

| | `blooddesign local` | `blooddesign serve` |
|---|---|---|
| For | You alone, without a login | Several people, who log in: a team, or a service for others |
| Other devices | `--host NAME`, with Tailscale | `ORIGIN`, behind a proxy |
| Data | `~/.local/share/blooddesign` | `~/.local/share/blooddesign-serve` |
| Settings | `~/.config/blooddesign/local.env`, when it is there | `~/.config/blooddesign/serve.env` |
| `--port`, `--data`, `--env`, `--check` | yes | yes |
| `status`, `install` | yes | yes |
| `backup FILE`, `restore FILE` | with `--local` | yes |
| `init`, `invite`, `operator` and the other commands for accounts | no | yes |

- **Settings** come from the options, then from the environment, then from the file, as [for `serve`](#settings). `local` uses `PORT`, `DATA`,
  `CHAT_WORKERS`, `HOUSE_MODEL`, `GUESTS`, `NAME`, `BRAND`, `CONTACT`, `LOG_REQUESTS`, `SECRET`, those of Chrome and of [telemetry](#telemetry). It does nothing with all others.
- **Start it with the computer**: `blooddesign local install` shows a file for launchd, or for systemd as a service of your user, with the options that you give
  it. `--write` puts it where it belongs, and says how to start it.
- **How it is doing**: `blooddesign local status` shows its version, designs and storage.

The server alone does the same with `server --local [PORT [HOST]]`.

### From your other devices, with Tailscale

`--host` names the one other address that it answers to. The server still listens on `127.0.0.1` only, and Tailscale forwards to it:

```sh
blooddesign local --host my-computer.my-tailnet.ts.net
tailscale serve --bg --https=8080 http://127.0.0.1:8080
```

Open `https://my-computer.my-tailnet.ts.net:8080`. Agents use the same address with `/mcp`, and all links are built from it.
When Tailscale serves it on another port than `--port`, add that one to the name: `--host my-computer.my-tailnet.ts.net:443`.

Whoever reaches that address is you, with all rights. In a tailnet with other people, limit who may with its access rules.
What comes through Tailscale Funnel is refused. `tailscale serve --https=8080 off` ends the forwarding.

## Log in without a password

Set up mail, Google or GitHub, or all of them. The server then takes no passwords. An account from before stays, and
its old password is deleted when its owner comes in the new way for the first time. Accounts belong to an address: whoever shows that it is theirs gets
in, in whatever way. Only who is in `SIGNUP_ALLOW`, was invited, or has an account can come in.

- **Google**: in the [Google Cloud console](https://console.cloud.google.com/auth/clients), make a client of the type
  "Web application" with the redirect address `ORIGIN/with/google`, and publish the app under "Audience".
- **GitHub**: make an [OAuth app](https://github.com/settings/applications/new) with the callback address `ORIGIN/with/github`.
- **Mail**: over your [mail server](#mail), or with Resend, where you prove your domain first. `MAIL_FROM` is the sender.

Without any of them people have passwords, and a link for a new password goes to the log.

## Guests

With `GUESTS=20`, a visitor of `/try` can connect their coding agent without an account. A copy of the design then goes to the
server, with a key that opens only this design. Strangers write to your server that way, so there are limits:

- One visitor has at most 3 designs. Each is deleted after 24 hours.
- A design starts with at most 2 MB, and at most 10 MB are written into it.
- It keeps no uploaded pictures, versions, comments or design systems, and it has no model of yours.
- Pictures of it load nothing from other sites but Google Fonts, and those of your users go first.

Put a [proxy](#a-proxy-with-tls) in front, and set `PROXY`. Without them, all visitors count as one.

## Your own name, logo and colours

| Variable | What |
|---|---|
| `NAME` | What the app is called on the page, in mails and for agents. The command stays `blooddesign` |
| `CONTACT` | A mail address where people reach you. The page then shows it at the bottom, and where somebody needs an invitation |
| `BRAND` | A folder in the container with files that take the place of ours. Each is optional |

| File in `BRAND` | What |
|---|---|
| `icon.svg` | The logo |
| `apple-touch-icon.png`, `favicon.ico` | The logo for Safari on an iPhone, 180 x 180 without transparency, and for older browsers. With your own `icon.svg` and without these, there are none |
| `cover.jpg` | The picture of a shared link, 1200 x 630 |
| `privacy.html`, `imprint.html` | What you do with the data of people, and who you are. They are at `/privacy` and `/imprint`, and the start page and the login link them. Google asks for the first one, and Germany for both |
| `brand.css` | Colours. It comes after our styles, so it can change all of them |

[`web/src/look.css`](web/src/look.css) has the names of the colours, and `web/src/editor/editor.css` those of the canvas:

```css
:root { --deep: #14664b; --mat-soft: #dff0e8; --mat-text: #0f5a41; --pick: #1b8a63; }
:root[data-look="dark"] { --mat: #37a67e; --mat-soft: #183a2d; --mat-text: #79d3b1; --pick: #3cc191; }
```

```sh
docker run ... -e NAME=Paintbox -e BRAND=/app/brand -v ./brand:/app/brand:ro ghcr.io/anything-that-has-blood/blooddesign:latest
```

## Analytics

This is optional and off until `UMAMI_SITE` is set. The page then asks each visitor, and loads nothing of Umami before a yes. People
change their answer under "Analytics": at the bottom of the login, and in the menu of their account. The landing page and the documentation count nothing.

1. Run your own Umami, and add a website there. Its id is `UMAMI_SITE`.
2. Let your proxy send only `/u/script.js` and `/u/api/send` of `ORIGIN` to Umami, without the `/u`. The rest of Umami needs no way in.
3. Say in your `privacy.html` what you count, for how long you keep it, and how people take their yes back.

Umami gets the views that people open, without ids and secrets in the address, and the names of the tools that they use and of the requests
that change something. Of people with an account it gets the id and the email address. It never gets the names or contents of designs.

## Data

All data is in the volume `/app/data`: the database, the uploaded pictures and `secret`. Keep the volume as a whole. Without
`secret`, the model keys in the database cannot be read.

- **One server at a time**: a second one on the same folder waits for 5 seconds, then says who has it and ends. Its open designs
  would otherwise get lost, because each server keeps them in memory.
- **Before an update**: when a new version changes the tables, the server first copies the database to `backups/` in the same folder,
  as `designyard-VERSION.db` with the version of the tables. It keeps the last three. Uploaded files are not in there.
- **To go back**: a program refuses data that a newer one has changed. Stop the server, put the copy in the place of `designyard.db`,
  delete `designyard.db-wal` and `designyard.db-shm`, and start the old version. What was done since the update is lost.

The container begins as root only to give the volume to the user `app`. Then it goes on as `app`. `GET /health` answers `ok`.

### Backups

`blooddesign backup FILE.tar.gz` copies the database, the pictures and the typefaces, also while people work. `blooddesign restore FILE.tar.gz` puts
them into an empty data folder and never over data that is there. Both take `--env` and `--data` like the start.

- **The secret is not in it**, because it opens the keys of models of all workspaces. Keep a copy of `secret` from the data folder in another place, or
  use `--with-secret` and keep the file as safe as a password. Without the secret, only these keys are lost.
- **Each night**, with systemd: a file `/etc/cron.daily/blooddesign-backup` that root can run:

  ```sh
  #!/bin/sh
  set -eu
  to=/var/backups/blooddesign
  mkdir -p -m 700 "$to"
  /usr/local/bin/blooddesign backup "$to/$(date +%F).tar.gz"
  find "$to" -name '*.tar.gz' -mtime +14 -delete
  ```

- **From the container**: `docker exec blooddesign ./blooddesign backup /app/data/backups/today.tar.gz`, then `docker cp`. Delete it in the volume after that.
- **While it copies the database**, everybody waits for as long as that takes. A copy of the database is in `backups/` for that time.
- **Copy it to another computer**, and restore one now and then: `blooddesign restore FILE --data /tmp/try`, then `blooddesign serve --data /tmp/try --port 8090`.
- `blooddesign backup FILE --local` does the same for `blooddesign local`, also while it runs, and `blooddesign restore FILE --local` puts it back.

### Data of a person

- **Give**: people export their designs themselves, as `.blooddesign` files or one by one. What else there is: the address, the name, comments, chats with
  agents, votes, and which agent has a key. It is in the tables `users`, `comments`, `messages`, `votes` and `keys` of a backup, which any SQLite program opens.
- **Delete**: `blooddesign serve delete ADDRESS` deletes the account, its workspaces and all in them, its keys, invitations and entries in
  "What happened". In workspaces of others, comments and changes stay under the name "Somebody". Who owns a workspace with other people gives it to one of them first.
- **What is left**: backups, the copies in `backups/` that an update makes, and the log, which has the addresses of mails that were not
  taken, and whole mails when no mail is set up. Delete them after a time that you name in `privacy.html`.

## Before strangers may sign up

With `SIGNUP_ALLOW=*` anybody gets an account. Have this first:

1. Mail, Google or GitHub, so that an address belongs to who uses it.
2. `PROXY`, so that limits count for each visitor.
3. Limits: `LIMIT_DESIGNS`, `LIMIT_STORAGE_MB`, `LIMIT_PEOPLE`, and `LIMIT_RUNS` when there is a `HOUSE_MODEL`. Or [plans](#sell-plans), whose limits are fixed in the code.
4. `LOCAL_MODELS` not set, so that nobody reaches your own network through a model address.
5. A backup each night, and one that you restored to try it.
6. `CONTACT`, `privacy.html` and `imprint.html`.
7. The list of open points in [SECURITY.md](SECURITY.md#open-points).

What can wait: names and prices of plans as settings, and blocking a whole workspace. Until then, block its members.

## How large a computer

One process of the server holds all open designs, and does one thing after the other. So a fast processor helps more than many slow ones.

| Team | At the same time | Work of the server | Enough |
|---|---|---|---|
| 5 people | 1 open design, 2 draw | 1% of one thread, 20 MB | 2 threads, 1 GB |
| 50 people | 10 open designs, 10 draw | 5% of one thread, 30 MB | 2 threads, 2 GB |
| 500 people | 100 open designs, 100 draw | 25% of one thread, 60 MB | 4 threads, 4 GB |

The last column is an estimate from these numbers, with room for slower processors, larger designs, pictures and agents. Nobody has tried
it on such a computer. The others were measured with `node tools/try/load.mjs` on 28 December 2026, on a Ryzen 7 5700X, with designs of 200
layers. Who draws makes 5 changes a second without a rest, and everybody in the design gets them. Real teams rest most of the time.

This is how long a change takes to reach the others, in the best of several runs. Other programs kept that computer busy, so it can be faster:

| At the same time | Half of the changes within | 95% within |
|---|---|---|
| 50 people draw in one design | 19 ms | 52 ms |
| 100 people draw in one design | 57 ms | 153 ms |
| 25 designs, 2 people draw in each | 6 ms | 32 ms |
| 50 designs, 2 people draw in each | 34 ms | 171 ms |
| 500 people with 100 open designs, 50 draw | 64 ms | 248 ms |
| 500 people with 100 open designs, 100 draw | 62 ms | 358 ms |

- **Agents**: with 2, 8 and 16 `CHAT_WORKERS` at work, the server used 4%, 12% and 18% of one thread. A run has 6 drawings and one look.
  On top of the time in which the model speaks, it took 0.6 to 1.3 seconds with 2 agents and 1.7 to 3.2 seconds with 16. A stand-in took
  the place of the model. Each worker takes 6 MB, and Chromium for their pictures up to 130 MB. For people beside 16 agents, 95% of the
  changes arrived within 12 to 148 ms.
- **Memory**: an open design with 1,000 layers takes 3 MB, one with 10,000 layers 26 MB, and one with 20,000 layers 50 MB.
  A design holds at most 50,000 layers, which is about 125 MB at the same rate.
- **Large changes**: while somebody adds 50,000 layers at once, which takes 0.3 seconds, the changes of everybody else arrive
  within 0.14 seconds, measured on a Mac mini. When other programs keep the processor busy, it takes several times as long.
- **Start**: the server checks the whole database before it answers. With 1 GB that took 0.3 seconds, and up to 9 while other
  programs kept the computer busy. With 10 GB it took from 11 to 26 seconds.
  Uploaded pictures are not in the database.

## Sell plans

This is optional and off until all four variables are set. Without `STRIPE_KEY` the page shows no plans, and workspaces have only the limits of `LIMIT_DESIGNS`, `LIMIT_PEOPLE`, `LIMIT_STORAGE_MB` and `LIMIT_RUNS`.

1. In Stripe, make two products with a monthly price, Pro and Team. Their ids are `STRIPE_PRICE_PRO` and `STRIPE_PRICE_TEAM`.
2. Turn on the customer portal, and let people switch between the two prices and cancel there.
3. Add a webhook for `ORIGIN/hooks/stripe` with the events `checkout.session.completed`, `customer.subscription.created`,
   `customer.subscription.updated` and `customer.subscription.deleted`. Its signing secret is `STRIPE_WEBHOOK_SECRET`.
4. `STRIPE_KEY` is the secret key. Begin with the keys of the test mode.
