# Run it for a team

Run blooddesign on a server for several people. Each person logs in, and designs, components and models belong to a workspace that they share.

**Note:** Do not open sign-up to strangers on the internet yet. [SECURITY.md](../SECURITY.md) says what is protected and what is still open.

## Use the hosted version

[designyard.app](https://designyard.app) is the official hosted blooddesign. You need an invitation to log in.

## Run it with Docker

```sh
docker run -d --name blooddesign -p 8080:8080 -v blooddesign:/app/data \
  -e ORIGIN=http://localhost:8080 -e SIGNUP_ALLOW='*' \
  ghcr.io/anything-that-has-blood/blooddesign:latest
```

Open http://localhost:8080 and make an account. All data is in the volume `blooddesign`.

`ORIGIN` is the address that people open, and `SIGNUP_ALLOW` says who may make an account. `*` lets in everybody, so use a list of addresses on the internet.

## Run it without a container

1. [Install the program](install.md#install-blooddesign) on the server.
2. Run `blooddesign serve init`. It asks for the address, who may sign up, mail and logins.
3. Run `blooddesign serve`. It shows a link for the first account.

## Invite people

1. On the home page, open **Settings**, and then **People**.
2. Enter the email address of the person.
3. Choose what they can do: **Can look and comment**, **Can edit** or **Can manage**.
4. Click **Invite**.

If the server sends no mail, copy the link and send it yourself.

## Take your designs along

To begin with a copy of the designs that you made with `blooddesign local`, run `blooddesign serve copy-local` before the first start. The first account owns them.

## Next steps

[Run your own server](../HOSTING.md) has all settings: a proxy with TLS, mail, logins with Google and GitHub, backups, and your own name and logo.
