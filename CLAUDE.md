# blooddesign: notes for contributors

Run `sh tools/check.sh` before a push. The CI runs it again, then tries the finished image with `tools/try/whole.mjs` and, in a
browser, with `tools/try/page.mjs`. From `main` it publishes the image to `ghcr.io/anything-that-has-blood/blooddesign`, and
the landing page with the documentation to https://anything-that-has-blood.github.io/blooddesign/. The editor is not there: its links lead to
https://designyard.app/try.

| To do this | Run this |
|---|---|
| Run it here | `sh tools/dev.sh`, then http://localhost:5180 (`--no-page` leaves out Vite). `.env` can set another port, see `.env.example` |
| Run it as people do on their own computer, without a login | `sh tools/build.sh`, then `bin/blooddesign local` |
| Make the one-file programs of a release | `sh tools/release.sh`, then `sh tools/try/one.sh dist/blooddesign-macos-arm64` |
| Check and test all | `sh tools/check.sh` |
| A model without a key | `node tools/try/model.mjs`, then add `http://127.0.0.1:9444/v1` as a custom model |
| Logins, payments and mail, with stand-ins | `node tools/try/money.mjs` (takes `bin/`) |
| Merge two branches with a design | `node tools/try/merge.mjs` (takes `bin/`) |
| A day with a design in Git, with a server and a clone of its own | `node tools/try/sync.mjs` (takes `bin/`) |
| A design in a repository, with a stand-in for GitHub | `node tools/try/github.mjs` (takes `bin/` and `web/dist`) |
| Make the GitHub App of a server | `ORIGIN=https://... node tools/github-app.mjs` |
| Review a design in a pull request, with the steps of the workflow | `node tools/try/review.mjs` (takes `bin/`) |
| Compile the React code of components that stand for Ant Design | `(cd tools/try/code && npm ci)`, then `node tools/try/code.mjs` (takes `bin/`) |
| `blooddesign serve` from the outside: settings, first account, mail, backup | `node tools/try/serve.mjs` (takes `bin/`, or the program that `BLOODDESIGN` names) |
| `serve install` with a real systemd or launchd | `node tools/try/service.mjs dist/PROGRAM`, only on a computer of the CI: `release.yml` does it on Linux, and on macOS only with `gh workflow run release.yml` |
| The landing page and the documentation, as on GitHub Pages | `. tools/env.sh && blood build site -o bin/site && bin/site web/pages pages`, then `node tools/try/site.mjs` (`SERVER` tries those of a server) |
| Use the editor without an account | `SERVER=http://localhost:5180 node tools/try/trial.mjs` |
| Take the pictures of the editor for the start page | `SERVER=http://localhost:5180 node tools/start.mjs` (`CHROME_BIN` names the browser) |
| Make `favicon.ico` and the icon for iPhones from `icon.svg` | `node tools/icons.mjs` (`CHROME_BIN` names the browser) |
| Use the page as people do | `(cd tools/try && npm ci)`, then `SERVER=http://localhost:5180 node tools/try/page.mjs` |
| Try one design for phone, tablet and desktop | `SERVER=http://localhost:5180 node tools/try/sizes.mjs` |
| Bring a typeface into a design | `SERVER=http://localhost:5180 node tools/try/fonts.mjs` |
| Play frames that give way to each other with motion | `SERVER=http://localhost:5180 node tools/try/motion.mjs` |
| Bring in a Figma file, by hand and by an agent | `SERVER=http://localhost:5180 node tools/try/figma.mjs` |
| Bring in web pages, also from Claude Design | `SERVER=http://localhost:5180 node tools/try/web.mjs` |
| Give designs to somebody else as a file | `SERVER=http://localhost:5180 node tools/try/share.mjs` |
| Comment on a design, on a desktop and a phone | `SERVER=http://localhost:5180 node tools/try/talk.mjs` |
| Check the contrast, the texts and the spaces of a design, on a desktop, a phone and as an agent | `SERVER=http://localhost:5180 node tools/try/checks.mjs` (needs the worker) |
| Compare versions, bring a part of an old one back, and decide a conflict of `sync` | `node tools/try/compare.mjs` (takes `bin/` and `web/dist`) |
| Make a design system from the code of a sample project, and take over later changes | `node tools/try/fromcode.mjs` (takes `bin/` and `web/dist`) |
| Measure how much a server can take | `sh tools/build.sh`, then `node tools/try/load.mjs` (its first lines say how to measure only a part) |
| Try the looks of words in a text | `SERVER=http://localhost:5180 node tools/try/words.mjs` |

## How it fits together

- `engine/` holds a design as nodes, pages and values. All that changes it is an `Op`. The server and the page (as
  WebAssembly) run the same code, so a change shows at once and both sides come to the same result.
- `Session` is the engine in a page: it keeps what is not confirmed, puts the changes of others under one's own, and undoes
  only one's own steps. Steps with the same `group` are undone together.
- What an instance changes is in `over`, by the id of a node of its component. When that node is an instance too, the key goes on
  into its component: `inner/dot/text`.
- `engine/sizes.blood`: the phone or tablet version of a frame is an instance with a `size`. It shows the frame's own layers, and
  `over` keeps what is different there. `export.blood` turns the versions into `@media` rules of one page.
- `engine/codelink.blood`: `stands_for` of a component says which code it is, and the variants of a family share it (`code_of`). `export.blood` then
  writes that component in place of the layers, with the rest in a comment. Links come from strangers and become code: each field goes through
  `checked`, and `code_tests.blood` has the attacks. `CodeLink.tsx` sets it, agents use `edit_nodes`, and `compare.blood` names files that stayed behind.
- `code/` reads a project with React and Tailwind: texts in, a design out, and it runs nothing. `theme.blood` has the values, `tsx.blood` reads the code,
  `parts.blood` finds components and variants, `tailwind.blood` turns classes into styles, `draw.blood` draws, and `reading.blood` puts all together. What it cannot
  read it has to say in `why`, and never leave out in silence. `cli/fromcode.blood` finds the files, `server/fromcode.blood` keeps a reading until a person has chosen,
  and `web/src/pages/fromcode.tsx` shows it. The ids come from paths and names, so that the next reading finds the same components.
- Figma files: `figopen.blood` opens a `.fig` or what Figma copies, `kiwi.blood` and `figfile.blood` read its records,
  `figma.blood` turns instances into layers, and `figlook.blood` and `fignet.blood` give them styles and drawings.
  `figlink.blood` then compares each copy with its component: one that has the same layers becomes an instance with its
  differences, and any other one stays layers, so nothing looks different. The page runs it in a worker, `figbring.blood` leads it through fonts and pictures, and `server/figma.blood` does it for agents. Files come from strangers: a damaged one must fail with words.
- Web pages: `webfile.ts` says what is in an HTML file or a ZIP, and which screens. `webread.ts` runs each page in `read.html`, a closed frame
  like that of live frames, which writes down what it shows with the styles of its author. The engine then imports that as HTML from anybody:
  the page is a stranger and can answer in the name of ours.
- `engine/repeats.blood` finds values without a name and layers with the same structure, and makes values and components of them.
  Layers may differ only in what is in `FREE`; anything else that is different keeps a copy as layers, so nothing ever looks different.
- `.blooddesign` files: `engine/bundle.blood` has the form, `server/bundles.blood` makes and takes them. Whatever a design begins to need
  from its workspace has to go into the file too. When an older blooddesign could no longer read it, raise `BUNDLE_VERSION`. Files come
  from strangers: everything in them goes through the same checks as a drawing.
- A design as a folder for Git: `engine/folder.blood` writes and reads the files (`docs/folder.md`), `diff.blood` finds the `Op`s from one design
  to another, `merge.blood` puts two designs together that came from the same one, and `mergefile.blood` does it for one file, for Git. The same
  design has to give the same bytes. Whatever a design begins to keep has to go into the folder and into `diff.blood` too.
- `cli/sync.blood` keeps a folder and a design in step. `.blooddesign/state.json` in the folder has what both had last. The server takes changes
  first, then the plan for the files is kept, then they are written, so that it may stop anywhere: `sync_tests.blood` stops it at each
  step. `server/sync.blood` answers it, takes a key of the kind `api` only, and never hears of a path.
- `cli/check.blood` says what is wrong in a folder, and `compare.blood` what changed between two commits, which `commits.blood` reads with `git`.
  What looks different is found by drawing each screen of both designs as HTML without names and values, and looking for the names of values in it.
  `review.blood` makes the page. All of it comes from strangers: a name goes through `md` or `text_of`, a design is only drawn in a frame without
  scripts, and `docs/design-review.yml` stays without secrets. `system.json` in the folder has the values that `check` compares with.
- What `sync` cannot decide, people decide in the page. `cli/asked.blood` sends the conflicts with the designs of both sides, `server/asked.blood`
  keeps them, with bounds, until all are decided, and `Choose.tsx` shows them. A decision has the name of the conflict and of what both sides had,
  so it does not count any more when one of them changes. A key may ask and read, and only a person in the page decides.
- `differ/` compares versions of a design in the page, and is WebAssembly of its own, `differ.wasm`, for the same reason as `reader/`. `Changes.tsx`
  and `Choose.tsx` lie over the canvas and load it when somebody opens them. `Sides.tsx` draws only what is picked, as a page without scripts in
  which each layer has its id (`Use.Marked` in `export.blood`), and puts lines around the layers. `engine/bring.blood` finds the `Op`s that bring
  something back, with what it needs. Whatever a design begins to keep has to come back there too.
- `server/github.blood` knows which design lives in which repository, and never sees a token or the private key. `worker/github.blood` signs as the
  App, reads and writes the repository, and merges with a key of the kind `git`, which opens `/folder` of one design until its job ends.
  `cli/afar.blood` is the code of `sync` on files in memory, so both ways merge alike. Nothing is pushed to the branch that a design follows, and
  no branch is forced. A message of GitHub is only a reason to look there. The first pull request brings the folder, so a copy keeps in `start` how
  the design was when the branch began. What both sides changed goes through `asked`, and `go_on_after` starts the next look.
- WebAssembly loads through `loadCode` in `load.ts`, which tries again past the cache and says why it failed.
- `reader/` reads Figma files and is WebAssembly of its own, `figma.wasm`: everybody loads the engine, so keep it small.
- The page opens a design before it hears of changes. `here` answers the number of the last change, and `catchUp` in `studio.ts` loads
  the design again if one was missed. The engine is built with `--opt z`, and `tools/pack.mjs` puts a `.br` beside each file of the page.
- `server/rooms.blood` keeps open designs in memory. `Rooms.change` is the only way to change one: it writes the change,
  applies it and tells everyone over server-sent events.
- `server/packed.blood` sends files of the page and whole designs compressed, and does that work once for each version. `soon` in
  `covers.blood` names what a view needs next, so that it loads at once. Safari would load data twice that way, so it gets fewer names.
- `Member` and `Place` are the only ways to a workspace and a design, and only `enter` and `open_place` make them. A new
  function takes one of them instead of an id. What belongs to somebody else is `.NotFound`.
- `/try` begins with `web/public/sample/travel.json`, a design as the editor saves it, with its pictures beside it: `is_sample` in
  `css.blood` lets only those through. `/try?sample=ferry` is the small one that the tests use, from `sample.ts`.
- `server/folder.blood` lets one server at a time use a data folder, and copies the database before `schema.blood` changes its tables. A program
  refuses data of a newer one.
- `server/guests.blood` has the designs of `/try` whose visitor connected an agent. A key of the kind `guest` is all that opens
  one, for the page and for the agent. Whatever such a key may reach is open to strangers: keep it bounded.
- `server/local.blood` is the mode without a login: every request gets the session of one user, and an agent without a key is that
  user too. `is_from_here` is all that protects it, so no route may go around it. There are no accounts and nobody else in it.
- `blooddesign local` and `blooddesign serve` are one thing in `cli/serve.blood`: `run_service` starts both, and the flag `local` tells them apart. A new option or
  setting is for both, or says in `check_options` or `NOT_LOCAL` for whom it is. `cli/programs.blood` starts, looks after and stops the programs.
- `cli/serve.blood` is `blooddesign serve`, the service with logins, which the container runs too. `SETTINGS` in `cli/settings.blood` has each
  setting, how it is checked, and which program gets it: a new one goes there, or no program ever sees it.
- `server/operate.blood` has what operators and `blooddesign serve status|invite|block|..` do. The commands of `cli/operate.blood` reach it over
  `/internal/operate` with the key that `listen` writes to `control` in the data folder. An operator must never get at designs of others:
  what opens an account is for the computer only, see `.Operate` in `api.blood`.
- `cli/backup.blood` copies a data folder. A new file or folder in there has to be in `kept_files`, or a restore loses it.
- `cli/install.blood` has the files for systemd and launchd. For root, settings and data are those of the system.
- `process/` has the calls to the C library for the programs that blooddesign starts, so no shell is between them: a larger stack, which they inherit, the pipes 3 and 4
  of Chrome, and `with_parent`, which ends a server or worker when the program that started it is gone. `END_WITH_PARENT` turns the last one on. A new thread in the server has to begin
  after `Signals.open`, or on Linux the signal to stop ends the server before it closes its database: `tools/try/one.sh` looks at that.
- `worker/browser.blood` starts Chrome and speaks to it over pipes. With `CHROME=host:port` it uses one that runs already.
- `worker/smtp.blood` sends mail to a mail server. `SECURITY.md` lists threats with answers: correct it when an answer changes.
- A release is one file for each system: `tools/release.sh` attaches the server, the worker and the page to the end of the program, and
  `cli/parts.blood` unpacks them. To release, raise `VERSION` in `cli/main.blood`, push the tag `v` with that version, wait for
  `release.yml`, which builds the Linux programs into a draft, and run `sh tools/publish.sh` on a Mac, which adds its own and publishes.
- Telemetry is `bl.otel`, set up in `listen` in `server/main.blood`. Traces and the log get the address from `loggable` and the name from
  `route_of`, because an address can hold a secret. Never pass them the whole one.
- `worker/` is another process. It takes jobs from `/internal/claim`: `chat` runs a model with the tools of the MCP server,
  `look` takes a picture with Chromium, `mail` sends one. It has no database. Chromium reaches no address outside: `camera.blood` gets pictures and
  fonts for it, through a client that refuses private addresses.
- `painter/` draws the canvas with WebGL. The browser still lays out the design: `painter.ts` reads
  where elements and words are and how they look, `scene.blood` turns that into quads, `atlas.blood` finds places for words and
  drawings on textures, `gradient.blood` and `effects.blood` read gradients, filters and blend modes, and `shaders.blood` has the programs.
  An element with a filter, a blend mode or opacity over several parts is drawn beside the canvas first: `Scene` gives calls of the kinds BEGIN and END for it. The elements stay in the page for screen readers and to type in, but their
  world has no height and clips, so the browser paints nothing of them; on touch screens they are hidden as well, because Safari kept their pictures in memory, and `Canvas.say` gives screen readers a copy of the words. A look is read again only inside of what changed (`Kept`), and a drag goes
  through `Canvas.moved` to `Scene.move_item` without reading. A gesture calls `touched` with its elements; `stale()` reads all. `decode.ts` decodes pictures beside the page.
  What it cannot draw is in `painter.missing`, from `Style.read` and `lacksOf`: then `Canvas.leavePainter` goes back to HTML while that design is open.
  A property that people can newly set has to be drawn or be in one of the two. Without a graphics card the painter does not start, so a headless
  browser shows HTML; `withCard` in `page.mjs` lets it start there.
- `trace.ts` notices that a browser ended the page while the painter drew it. That tab then draws with HTML for a day.
- `site/` has what people see before they come in, and `web/` only the app. `bin/site` makes plain HTML of the templates in `site/` and of the Markdown in `docs/`:
  whole pages for GitHub Pages, and for a server pages with marks such as `{{#sells}}`, which `server/front.blood` decides. A new guide needs its name in
  `site/contents.blood`. A dead link stops the build. Colours and buttons are in `web/src/base.css`, which both use.
- `web/src/pages/desk.tsx` is the home: the panel and what is beside it. `designs.tsx` has all designs (`Overview`), the list in the panel, and
  the screens of one.
  `/api/files/ID/screens` names the screens, and `thumb?node=` draws one. A design keeps how many it has in `files.screens`, which
  `rooms.blood` counts at each change; -1 means that nobody has counted yet.
- Each design has a small picture of its first screen. `want_pictures` in `covers.blood` notes the old ones when somebody opens the list, the worker
  draws one at a time, and `pictured` is the change that it shows. `Cover` uses it only when that is the last change, and else draws the screen itself.
- A list that loads shows its shape: use `Hollows` in `designs.tsx`, or `.hollow` for a single picture. `Wait` is for what fills the page.
- `web/src/opening.tsx` is the one loading screen, the drop of the logo. Use it for each wait that fills the page, with words for screen readers.
  `Wait` beside it also shows why it failed, with a button to try again: prefer it wherever something loads from the server.
- `engine/guard.blood` names the values of a design that are not in its design system, each with the closest one. The server and the page ask the
  same code. Drawings and live frames only give a hint. A property that can hold a colour, a typeface or a shadow has to be in `kind_for`.
- `server/guard.blood` has the setting of a design for this: off, tell agents, or refuse their changes. A new tool that changes a design has to
  ask `watch_of`. People are never stopped: `web/src/editor/House.tsx` shows them the same list, beside the values.
- `slides.ts` reads what a frame looks like in a hidden frame, and `pptx.ts` writes it as a PowerPoint file. What it cannot carry over has to be
  in the notes that people see after it. `reading.ts` has what it shares with the painter.
- `ComponentPicture.tsx` shows a component in the Library with the HTML of `Desk.shelf_html`, only when it is in view.
- `engine/combine.blood` makes one drawing of several shapes, and `outline.blood` has their curves. Curves are cut as short lines, and each
  piece remembers its curve and the place on it, so that the result is made of curves again. `tracks.blood` reads and writes the columns of a grid.
- `engine/names.blood` says from which zoom on the name above each screen has room, once for each change and not while zooming.
- `engine/checks.blood` has the rules of the Checks panel and of the tool `check`. `web/public/measure.js` only writes down what a browser shows, and judges nothing:
  `checker.ts` runs it in a hidden frame without scripts, and the worker in its own Chrome. `checker.ts` measures a screen again only when its HTML changed. The `key` of a
  finding has to stay the same while the fault does, because `server/checks.blood` keeps the ignored ones by it. A rule that is often wrong is worse than none: what it cannot know, such as text on a picture, it leaves out.
- `server/turns.blood` keeps how to take back each change of an agent, by turns, and `engine/takeback.blood` works out what still can be
  taken back. The page makes these changes as those of the person. A change of an agent gets its tag from `turn_tag`, or no turn has it.
- `server/tools.blood` has the tools for agents. The agent in the page uses the same ones, with a key for one design.
- Commenting is the tool `note`, which stays on until somebody leaves it and only reads. A new key, button or gesture that changes the design
  has to do nothing while `s.tool` is `note`.
- `web/src/editor/canvas.ts` draws and measures, `studio.ts` holds what is open, `gestures.ts` and `keys.ts` listen, and
  `commands.ts` does things. `words.ts` is there while somebody writes in a text, and `letters.ts` keeps its markup tidy. The engine decides which elements change; the page does not compare anything.

## Rules

- The interface keeps to `PRINCIPLES` in `server/shelf.blood`, which agents get over MCP. For feedback use the parts of `ui.tsx`: `Act` and
  `Trouble` with `useWork` for a button, `Way` for a link to a view that loads its code later, and `during` for work from a menu.
  Never call `post`, `patch` or `remove` from a plain button.
- Requests go through `ask` in `api.ts`, which ends one that gets no answer. Bloodline limits only what the server waits for, and a
  connection that a phone lost is silent. Code of a view loads through `within` in `route.ts`.
- A narrow window has the same panel and the same functions as a wide one. Only the arrangement differs.
- A command or a component never searches `s.layers` on each change: a design has thousands. `seen` tells about the picked layer.
- **The canvas stays fast.** Moving the view changes three transforms, of `world`, `notes` and `over`. No Solid component for a node, no measuring while
  something moves, and one drawing for each frame (`s.draw()`).
- Values that commands and components share are a `cell`: `.now` for commands, `.see()` in components.
- HTML from people and agents goes through `engine/import.blood`, which keeps only what it knows. Never put it in the page
  another way. Live frames run in a closed frame, see `live.ts` and `LIVE_POLICY`.
- Typefaces come from our own server: `web/fonts.mjs` takes those of `web/src/editor/fonts.ts` from their packages. A look uses only
  these. The browser of a visitor asks Google only for a name that somebody typed by hand.
- Uploaded pictures have smaller copies. `worker/shrink.blood` makes them as a job, `copy_of` in `files.blood` sends one for `?side=`, and
  `engine/pictures.blood` chooses which one the canvas loads. Only a picture with a width or height in pixels may have one, because any other
  is as large as its file.
- Typefaces that people upload (`engine/faces.blood`) are files of the workspace, and a design keeps where they are. Whoever names one
  gets its files first, from `Rooms.change`, so that nobody asks Google for the name of a brand's font.
- Everything a browser may load is in `POLICY` in `server/main.blood`.
- New tables and columns are a new entry in `server/schema.blood`. Never change one that was released.
- Looks share the names of their values. A test checks that each can be read in light and dark.
- A guide in `docs/` begins with one sentence that says what it is for. It uses sentence case, numbered steps, standard terms, and the names of buttons
  exactly as the app has them, in **bold**. Change it together with what it describes.
- Dependencies have exact versions.
- Each release that people notice gets its own `changelogs/DATE-NAME.md`, with pictures in `changelogs/pictures/`, and a line in
  `changelogs/README.md`.
- The names `designyard.db`, `designyard` and `designyard-seal` in `server/` come from the first name of the project. A change makes
  the kept designs, logins and model keys of each running server unreadable.

- On touch screens the painter keeps only pictures near the view, at most `MOST_BYTES`, and lets go of a page when another opens. Phones
  end a page that takes more. Check memory in Safari, not only in Chrome.

## Blood

`. tools/env.sh` puts the right version on the path. `blood guide` and `blood show NAME` explain the language and the library.
Read `.claude/skills/blood/SKILL.md` before you write or change Blood code; open its `references/` and `examples/` only when you
need them. This page wins where they disagree. If `tools/env.sh` finds no `blood`, install it as the "Install" section of the skill says.

- There is no `+` for texts: use `"$a ${b.c}"` or `out.push(..)`.
- A slice or a view that is kept needs `.clone()`. A parameter that is changed is `mut p: T`, and the call says `mut x`.
- Text with `"` is easiest as `r#"..."#`; nothing is filled in there.
- `match (try f()) { .Ok(x) => .., .Err(e) => .. }` handles a failure, `f() ?? other` replaces it, and `f()?` passes it on.
- Bloodline runs one handler at a time, so nothing in a handler may wait. Slow work is a job, and its answer a `Later`.

### Keep the skill at the version of `toolchain`

When `toolchain` in `workspace.blood` changes, or differs from the "snapshot" version near the top of `SKILL.md`, run this from the
root of the repository and commit the result with the new version. Do not edit the copy by hand: the next update replaces it.

```sh
(
  set -e
  . tools/env.sh
  v=$(sed -n 's/.*toolchain: "\(.*\)".*/\1/p' workspace.blood); d=.claude/skills/blood; t=$(mktemp -d)
  [ -d ~/.blood/toolchains/"v$v" ] || blood toolchain install "$v"
  git clone -q --depth 1 --branch "v$v" https://github.com/anomalyco/blood "$t/blood"
  git rm -rq "$d"; mkdir -p "$d"
  cp -r "$t/blood/skills/blood/." "$t/blood/LICENSE" "$d/"
  cat ~/.blood/toolchains/"v$v"/share/skill/SKILL.md > "$d/SKILL.md"
  git add "$d"; git diff --cached --stat; grep -n snapshot "$d/SKILL.md"
)
```
