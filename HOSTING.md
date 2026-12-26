# Run your own server

The image has everything in one container: the server, the page, the workers and Chromium. It is for Linux on x86-64.

```sh
docker run -d --name blooddesign --restart unless-stopped \
  -p 8080:8080 -v blooddesign:/app/data \
  -e ORIGIN=https://design.example.com \
  -e SIGNUP_ALLOW=you@example.com \
  ghcr.io/anything-that-has-blood/blooddesign:latest
```

Put a proxy with TLS in front of port 8080. Each push to `main` also has an image with the hash of the commit as its tag: use
one of these to stay on a version.

## Settings

| Variable | What |
|---|---|
| `ORIGIN` | Where visitors reach it, without a slash at the end. All links are built from it |
| `SIGNUP_ALLOW` | Who may make an account without an invitation: `*` for everyone, or addresses and `@domains` with commas between them. Empty: only people who were invited |
| `HOUSE_MODEL` | A model for everyone: `kind\|name\|address\|key\|model\|vision`. Without it, each workspace adds its own |
| `LOCAL_MODELS=1` | Lets workspaces use models on private addresses, such as Ollama |
| `CHAT_WORKERS` | How many agents work at once. 2 when it is not set |
| `RESEND_KEY`, `MAIL_FROM` | Sends mail with [Resend](https://resend.com). Without them, a link for a new password goes to the log |
| `SECRET` | Seals the kept model keys. Made and kept in the data folder when it is not set |

An entry with an `@domain` in `SIGNUP_ALLOW` works only when mail is set up.

## Data

All data is in the volume `/app/data`: the database, the uploaded pictures and `secret`. Keep the volume as a whole. Without
`secret`, the model keys in the database cannot be read.

The container begins as root only to give the volume to the user `app`. Then it goes on as `app`. `GET /health` answers `ok`.

## Sell plans

This is optional and off until all four variables are set.

1. In Stripe, make two products with a monthly price, Pro and Team. Their ids are `STRIPE_PRICE_PRO` and `STRIPE_PRICE_TEAM`.
2. Turn on the customer portal, and let people switch between the two prices and cancel there.
3. Add a webhook for `ORIGIN/hooks/stripe` with the events `checkout.session.completed`, `customer.subscription.created`,
   `customer.subscription.updated` and `customer.subscription.deleted`. Its signing secret is `STRIPE_WEBHOOK_SECRET`.
4. `STRIPE_KEY` is the secret key. Begin with the keys of the test mode.
