# Run your own server

The image has everything in one container: the server, the page, the workers and Chromium. It is for Linux on x86-64.

```sh
docker run -d --name blooddesign --restart unless-stopped \
  -p 8080:8080 -v blooddesign:/app/data \
  -e ORIGIN=https://design.example.com \
  -e SIGNUP_ALLOW=you@example.com \
  ghcr.io/anything-that-has-blood/blooddesign:latest
```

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
can read, or where `--data` says. Pictures need Chrome or Chromium on the computer. The container runs the same command.

## Settings

They come from the options of the command, then from the environment, then from the file `~/.config/blooddesign/serve.env`, or the one
that `--env FILE` names. The first that has a setting counts. A change counts from the next start on.

- **The file** has a `NAME=value` in each line, quotes around a value where they help, and `#` for comments. It is only read, never
  run, and nothing in it is filled in. A name that does not exist is an error, with the name that you may have meant.
- **Before the start** all settings are checked. What cannot work stops the start. What only leaves something out is said, such as a
  `RESEND_KEY` without `MAIL_FROM`. `blooddesign serve --check` does only this. It shows no secrets, and ends with 1 when nothing would start.
- **Secrets in files**: `SECRET`, `RESEND_KEY`, `GOOGLE_SECRET`, `GITHUB_SECRET`, `HOUSE_MODEL`, `STRIPE_KEY` and `STRIPE_WEBHOOK_SECRET`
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
| `RESEND_KEY`, `MAIL_FROM` | Sends mail with [Resend](https://resend.com): links to log in, and invitations |
| `GOOGLE_ID`, `GOOGLE_SECRET` | Lets people log in with Google. `ORIGIN` must start with `https://`, or be on `http://localhost` |
| `GITHUB_ID`, `GITHUB_SECRET` | Lets people log in with GitHub, with the same rule for `ORIGIN` |
| `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_CLIENT`, `GITHUB_APP_SECRET`, `GITHUB_APP_HOOK`, `GITHUB_APP_KEY` | Lets designs live in repositories at GitHub, see [Designs in repositories](#designs-in-repositories) |
| `UMAMI_SITE` | The id of a website in [Umami](https://umami.is), which then counts how people use the app, see below |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Sends traces, metrics and logs to an OpenTelemetry collector, see [Telemetry](#telemetry). Empty: nothing is sent |
| `ADDRESS`, `PORT` | Where it listens. `127.0.0.1` and `8080` when they are not set, and `0.0.0.0` in the container. Chrome takes the port after it |
| `DATA` | The folder with all data |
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

The limits for each visitor go by `cf-connecting-ip`, or without it by the last address in `x-forwarded-for`. So the proxy has to
set `x-forwarded-for`, and to remove a `cf-connecting-ip` that does not come from Cloudflare. Otherwise a visitor can choose an address.
Changes come as a stream, which the proxy must not hold back, and a Figma file can have 41 MB on its way.

**Caddy** gets the certificate by itself:

```
design.example.com {
  reverse_proxy 127.0.0.1:8080 {
    header_up -CF-Connecting-IP
  }
}
```

**nginx**, with a certificate that you have:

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
    proxy_set_header CF-Connecting-IP "";
    proxy_buffering off;
    proxy_read_timeout 1h;
  }
}
```

**Cloudflare Tunnel** needs no open port, and sets `cf-connecting-ip` itself: make a tunnel with the service `http://127.0.0.1:8080`.

**Tailscale** is for people in your tailnet: `tailscale serve --bg --https=443 http://127.0.0.1:8080`, with
`ORIGIN=https://my-computer.my-tailnet.ts.net`.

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
yourself, or build it with `sh tools/build.sh`, which makes `bin/blooddesign`. `--port` takes another port than `8080`, and Chrome takes the one after it.

- **No login**: every request belongs to one user, who has a workspace from the start. The API and `/mcp` need no key.
- **Only this computer**: the server listens on `127.0.0.1`. It refuses a request with another `Host`, and one that another
  website sends, with status 403. Any program that runs on the computer can read and change the designs.
- **Names**: others see each of your devices by its kind, such as Mac or iPhone, and each agent by the name that it gives when it connects.
- **Program**: the first start of a version unpacks the server and the page into `~/.cache/blooddesign`, about 40 MB, and removes those of versions that no longer run.
- **Data**: designs are in a SQLite database in `~/.local/share/blooddesign`, or in the folder that `DATA` names.
- **Pictures**: PNG, PDF and previews need Chrome or Chromium. `CHROME_BIN` names one that is not found by itself.
- **Not there**: mail, Google, GitHub, payments and invitations. Their settings are ignored. There is no Share either, because
  whoever reaches it can open every design.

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
- **Mail**: prove your domain at Resend. `MAIL_FROM` is a sender of it, such as `blooddesign <hello@example.com>`.

Without any of them people have passwords, and a link for a new password goes to the log.

## Guests

With `GUESTS=20`, a visitor of `/try` can connect their coding agent without an account. A copy of the design then goes to the
server, with a key that opens only this design. Strangers write to your server that way, so there are limits:

- One visitor has at most 3 designs. Each is deleted after 24 hours.
- A design starts with at most 2 MB, and at most 10 MB are written into it.
- It keeps no uploaded pictures, versions, comments or design systems, and it has no model of yours.
- Pictures of it load nothing from other sites but Google Fonts, and those of your users go first.

Put a [proxy](#a-proxy-with-tls) in front that sets `cf-connecting-ip` or `x-forwarded-for` itself. Without one, all visitors count as one.

## Your own name, logo and colours

| Variable | What |
|---|---|
| `NAME` | What the app is called on the page, in mails and for agents. The command stays `blooddesign` |
| `CONTACT` | A mail address where people reach you. The page then shows it at the bottom, and where somebody needs an invitation |
| `BRAND` | A folder in the container with files that take the place of ours. Each is optional |

| File in `BRAND` | What |
|---|---|
| `icon.svg` | The logo |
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
change their answer under "Analytics": at the bottom of the start page and of the login, and in the menu of their account.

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
- **Large changes**: while somebody adds 20,000 layers at once, everybody else waits once: about 0.3 seconds, and 3 seconds when
  other programs kept the processor busy.
- **Start**: the server checks the whole database before it answers. With 1 GB that took 0.3 seconds, and up to 9 while other
  programs kept the computer busy. With 10 GB it took from 11 to 26 seconds.
  Uploaded pictures are not in the database.

## Sell plans

This is optional and off until all four variables are set. Without `STRIPE_KEY` the page shows no plans, and workspaces have no limits, also for the runs of `HOUSE_MODEL`.

1. In Stripe, make two products with a monthly price, Pro and Team. Their ids are `STRIPE_PRICE_PRO` and `STRIPE_PRICE_TEAM`.
2. Turn on the customer portal, and let people switch between the two prices and cancel there.
3. Add a webhook for `ORIGIN/hooks/stripe` with the events `checkout.session.completed`, `customer.subscription.created`,
   `customer.subscription.updated` and `customer.subscription.deleted`. Its signing secret is `STRIPE_WEBHOOK_SECRET`.
4. `STRIPE_KEY` is the secret key. Begin with the keys of the test mode.
