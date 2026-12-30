# What protects blooddesign, and what does not yet

This is for people who run `blooddesign serve` or the image for others, and for whoever reviews the code. It is a list of what could go
wrong, with an answer to each. The authors made it themselves on 29 December 2026: **nobody from outside has checked it.**

## Report a problem

Please do not write what you found into a public issue. Open an [issue](https://github.com/anything-that-has-blood/blooddesign/issues) that
says only that you found something, and we answer there with a private way.

## Is it ready for the internet?

| Who can reach it | Our advice |
|---|---|
| You alone, with `blooddesign local` | Yes |
| A team, in its own network or a tailnet, with `blooddesign serve` | Yes, with [backups](HOSTING.md#backups) |
| A team over the internet, only with invitations, behind a proxy with TLS | At your own risk, and not for secrets, until the open points are done |
| Strangers who sign up themselves | Not yet. It works, but wait for the review from outside |

## Threats and answers

### People and logins

| What could happen | What stands against it |
|---|---|
| Somebody guesses passwords | Passwords are kept with Argon2id. Attempts are limited for each account and each visitor. With mail, Google or GitHub there are no passwords |
| Somebody takes a session | The cookie is `__Host-`, `Secure`, `HttpOnly` and `SameSite`. The database keeps only hashes of sessions, keys and links. Without `https://` in `ORIGIN` the service does not start, except on this computer |
| Another website acts for a visitor who is logged in | Each change needs a token that other websites cannot read |
| A link to log in, to reset or to invite is found later | Each works once and ends: after minutes, or after days for invitations. They do not get into the log or into telemetry, except when no mail is set up: then the log is how they reach people |
| Somebody makes the first account before the owner does | It takes the link that only the log of the server has |
| A coding agent gets more than it should | OAuth with PKCE. A key opens one workspace and ends when its owner is taken out, blocked or deleted |
| An address is claimed by somebody else | With mail, Google or GitHub an address is proven. **With passwords it is not**: then use invitations only |
| Somebody opens the designs of another workspace | `Member` and `Place` in the code are the only ways to a workspace and a design, and each request goes through them. What belongs to somebody else answers like what does not exist |

### What strangers send

| What could happen | What stands against it |
|---|---|
| HTML with scripts in a design | `engine/import.blood` keeps only what it knows, and the page allows no scripts but its own |
| Live frames, which are code | They run in a closed frame of another origin, without the account, without other designs, and without requests except for pictures, fonts and the known libraries |
| Damaged or huge files: Figma, `.blooddesign`, pictures, fonts | Everything has a largest size, also unpacked. Figma files are read in the browser of the person, and for agents in the server. A file that cannot be read fails with words |
| What `blooddesign from-code` sends | It takes a key for the whole workspace, has a largest size, and goes through the same checks as a drawing. Pictures of components are pages without scripts in a closed frame. The command runs nothing of the project and sends no source code |
| Too much work for the server | Limits on layers, sizes, open connections, and requests of each visitor. One process does all work, so **a heavy design still slows others for a moment**, see [How large a computer](HOSTING.md#how-large-a-computer) |
| Guests of `/try` who write to the server | Off without `GUESTS`. A guest key opens one small design for 24 hours |
| Uploaded pictures are seen by others | An address of a picture has a long random name, but **asks for no login**, so that pictures work in shared designs and exports. Who has the address sees the picture |

### Requests that the server makes

| What could happen | What stands against it |
|---|---|
| The address of a model leads into your network | Private addresses are refused, after the name is looked up and for the connection itself. `LOCAL_MODELS=1` turns that off: use it only when you trust everybody with an account |
| A design makes Chrome load something from your network | Chrome finds no address but this computer. The worker decides about each request, and gets pictures and fonts itself through a client that refuses private addresses |
| A page breaks out of Chrome | It runs without scripts, with Chrome's sandbox, a profile of its own and none of the settings. In the image the container takes the place of the sandbox |

### The computer that it runs on

| What could happen | What stands against it |
|---|---|
| Another user of the computer reads the data or the settings | The data folder and the settings file belong to one user, and the start warns when others can read the file |
| Another user takes over Chrome | It speaks over pipes and opens no port |
| Another user gives orders to the service | Commands need the key in `control` in the data folder, which only its owner reads. It is new at each start |
| A wrong option starts `serve` without a login | The mode without a login is a word of the command, `local`, and no setting. It listens on this computer only and refuses requests for other names. `serve` never uses it |
| Somebody copies the database | Keys of models are sealed with `secret`, which is another file, and which a backup leaves out. **Designs, names and addresses are not sealed**: encrypt the disk and your backups |
| The service itself is taken over | With systemd it has a user without rights that sees no home folders. In the image it runs as `app` without any rights |
| Whoever runs the service reads designs | The page for operators shows none, and has no way into an account. Who controls the computer can always read its data |

## Open points

Before the documentation recommends `serve` for strangers on the internet:

1. **A review from outside** of the code and of the cryptography in Blood: TLS 1.3, AES-GCM and Argon2id are implementations of its own that nobody audited.
   A proxy does the TLS for visitors. For requests that the server makes, to models and mail servers, there is only Blood's.
2. **Tests that send broken files at random** to the readers for Figma, `.blooddesign`, HTML and fonts, for hours and not only the known cases.
3. **An alarm** when logins fail often or a workspace grows fast. Today only the numbers in "This server" show it.
4. **A second factor** for accounts with a password.
5. **`serve` on macOS** in the automatic tests. They run on Linux.
