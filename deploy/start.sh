#!/bin/bash
# Starts blooddesign in its container. Settings, all optional but ORIGIN:
#
#   ORIGIN                  where visitors reach it, such as https://blooddesign.example.com
#   SIGNUP_ALLOW            who may make an account without an invitation: * for everyone, or addresses and @domains with
#                           commas between them, such as ada@example.com,@example.org. Empty: only who was invited
#   NAME, BRAND             another name for the app, and a folder with another icon.svg, cover.jpg and brand.css
#   CONTACT                 a mail address where people reach you
#   UMAMI_SITE              the id of a website in Umami, which counts how people use the app: see HOSTING.md
#   SECRET                  seals kept keys. Made and kept in the data folder when it is not set
#   WORKER_KEY              what the worker shows to the server. Made at each start when it is not set
#   HOUSE_MODEL             a model for everyone: kind|name|address|key|model|vision
#   LOCAL_MODELS=1          lets workspaces use models on private addresses, such as Ollama
#   RESEND_KEY, MAIL_FROM   sends mail, also links to log in without a password. Without them, a link for a new
#                           password goes to the log
#   GOOGLE_ID, GOOGLE_SECRET, GITHUB_ID, GITHUB_SECRET   let people log in with Google and GitHub
#   CHAT_WORKERS=2          how many agents can work at once
#   STRIPE_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_PRO, STRIPE_PRICE_TEAM   sells plans
set -euo pipefail
mkdir -p "$DATA"
if [ "$(id -u)" = 0 ]; then
  # A new volume belongs to root. The server gets its folder, and then runs without any rights beyond that.
  chown -R app "$DATA"
  exec setpriv --reuid=app --regid=app --clear-groups --bounding-set=-all --no-new-privs bash "$0"
fi
random() { head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'; }
if [ -z "${SECRET:-}" ]; then
  if [ ! -s "$DATA/secret" ]; then (umask 077 && random > "$DATA/secret"); fi
  SECRET="$(cat "$DATA/secret")"
fi
export SECRET WORKER_KEY="${WORKER_KEY:-$(random)}"
export SERVER=http://127.0.0.1:8080 CHROME=127.0.0.1:9222
ulimit -s 65520 || true

# Starts a helper again whenever it ends. Only when the server ends does the container end.
keep() { while true; do "$@" || true; sleep 2; done; }
# The pages that it opens have no scripts, and may ask for nothing but pictures and fonts: see worker/camera.blood.
# The worker gets these. The browser itself finds no address but this container.
camera() {
  rm -rf /tmp/chrome
  chromium --headless=new --no-sandbox --disable-dev-shm-usage --disable-gpu --no-first-run --disable-extensions \
    --disable-features=IsolateSandboxedIframes --host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1" \
    --remote-debugging-port=9222 --user-data-dir=/tmp/chrome about:blank > /dev/null 2>&1
}
# The helpers get no more than they need.
export HOME=/tmp
(unset SECRET WORKER_KEY STRIPE_KEY STRIPE_WEBHOOK_SECRET RESEND_KEY GOOGLE_SECRET GITHUB_SECRET HOUSE_MODEL; keep camera) &
(unset SECRET HOUSE_MODEL STRIPE_WEBHOOK_SECRET; keep ./worker quick) &
for _ in $(seq "${CHAT_WORKERS:-2}"); do (unset SECRET STRIPE_KEY STRIPE_WEBHOOK_SECRET RESEND_KEY GOOGLE_SECRET GITHUB_SECRET HOUSE_MODEL; keep ./worker chat) & done
exec ./server 0.0.0.0 8080
