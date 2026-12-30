# Files of a design folder

`blooddesign` can keep a design as a folder of text files, so that it lies in Git beside the code. This page describes the form.
[`engine/folder.blood`](../engine/folder.blood) writes and reads it.

```
design/
  design.json                name, design system, pages with what lies on them, typefaces
  values.json                shared values, in their order
  system.json                the values of its design system, to compare the design with
  screens/checkout.json      a frame, an instance or a live frame on a page, with all that is in it
  components/button.json     the same for components, also those of the page "store"
  pages/page-1.json          the other layers of a page, such as a text or a picture beside the screens
  live/n41.html              the code of a live frame
  assets/3f9a0c.png          a picture, named after what is in it
```

All text is UTF-8 with `\n`, two spaces for each step in, one property on each line, and a line end at the end. The same design
always gives the same bytes.

## design.json

```json
{
  "format": "blooddesign-folder",
  "version": 1,
  "name": "Ferry app",
  "system": {
    "id": "workbench",
    "name": "Workbench"
  },
  "pages": [
    {
      "id": "page1",
      "name": "Page 1",
      "loose": "pages/page-1.json",
      "layers": [
        "screens/checkout.json",
        "k3f9x-7"
      ]
    }
  ],
  "typefaces": [
    {
      "family": "Ferry Sans",
      "weight": "400",
      "file": "/assets/81b2.woff2"
    }
  ]
}
```

| Key | What it is |
|---|---|
| `format`, `version` | Says that this is a design, and in which form. A newer version is refused with words. |
| `system` | The design system that the design follows. It is left out when there is none. |
| `pages` | The pages in their order. `layers` has what lies on a page, from back to front: a file, or the id of a layer in the file `loose`. |
| `typefaces` | Uploaded typefaces that the design uses. Their files are not in the folder, because many licences forbid to pass them on. |
| `gone` | Pictures and components that the design names although they were gone already when it was written. Anything else that is missing is an error. |

## values.json

`values` is a list. Each value has a `name` and a `value`, and may have `dark`, `kind` (`color` when it is left out), `label`, `min`, `max`
and `step`.

## system.json

```json
{
  "system": "workbench",
  "values": [
    {
      "name": "accent",
      "value": "#1a56db",
      "dark": "#8ab4ff"
    }
  ]
}
```

A copy of the values of the design system, in the form of `values.json`. With it, [`blooddesign check`](review.md) says what is outside of the system without
a server. `system` is the `id` of the system in `design.json`. A copy of another system does not count, and `check` says so.

- `blooddesign sync` writes it, and brings the new values when the system gets a new edition. What somebody changes in it by hand goes again.
- It is only there when people or agents are told to keep to the system. When this is off for a design, `sync` takes the file away.
- A folder from before does not have it and stays as good as it was.

## A layer

```json
{
  "id": "k3f9x-12",
  "kind": "text",
  "name": "Total",
  "text": "€24.00",
  "style": {
    "color": "var(--ink)",
    "font-size": "17px"
  }
}
```

- `id` says which layer it is. The name of the file is for people: it stays when somebody renames the screen, so that the history
  of the file goes on.
- `kind` is `text`, `image`, `svg`, `instance` or `live`. A frame leaves it out, and so does every key whose value is the usual one.
- `layers` has what is in the layer, from back to front.
- `style`, `hover`, `press` and `over` keep their order, because with `overflow` and `overflow-x` the later one counts.
- `code` names the file with the code of a live frame.
- `stands_for` in a component says [which code it is](code.md): `from`, `name`, `props` and `text`.

A picture is `/assets/3f9a0c.png` in a layer, which is the file `assets/3f9a0c.png` in the folder.

Comments, votes, chats, versions and names of people are never in a folder.

## Reading

Everything in a folder goes through the same checks as a drawing. A file that is missing or that no page names, an id that is there
twice, an instance without its component, a value that cannot be, a key that nobody knows and a mark of a merge such as `<<<<<<<`
are errors that say the file and the line. Names of files never lead out of the folder.

## In step with a design

`blooddesign link` makes a pair of a folder and a design on a server, and `blooddesign sync` brings each side what the other one has.

- `.blooddesign/` in the folder has what both sides had the last time, the address of the design, and what is left to write. It belongs to one
  computer: a `.gitignore` of its own keeps it out of Git. It never has a key in it.
- A file changes only when something in it did. One that says the same in another form stays as you wrote it.
- Name a picture that you add yourself with letters, digits, `-` and `_`, at most 40, and an ending: `assets/boat.png`. When you change what is in it, give it
  another name, because `sync` goes by the name.
- When a server lacks an uploaded typeface or the design system, the folder keeps its name, and the design there goes without it.
- Nothing moves while Git is in the middle of a merge, a rebase, a cherry-pick or a revert.
- Links in the folder that lead somewhere else are refused.
- When both sides changed the same, nothing changes, and the page of the design asks its editors whose side counts. For that, `sync` sends the design of
  the folder and the one that both sides had to the server, which deletes them when all is decided, or after 30 days. `sync --watch`, and a `sync` in
  a terminal, wait and go on. Anywhere else `sync` ends with an error, and the next one takes what was decided. A decision does not count any more
  when one of the two sides changes again.

## Merging in Git

Git merges lines and does not know what a layer is. `blooddesign merge-file` merges by layer and property. Each person tells their own Git
about it once, and the repository says for which files:

```sh
git config merge.blooddesign.driver 'blooddesign merge-file %O %A %B %P'
```

`blooddesign link` writes this file into the folder:

```
# design/.gitattributes
*.json text eol=lf merge=blooddesign
live/*.html -text
```

- Changes of different layers, and of different properties of one layer, come together. When both sides changed the same property, or
  one took a layer away that the other one changed, there is a conflict: the file keeps our side and stays readable, and theirs lies in
  `.blooddesign/conflicts/`, which Git leaves out.
- Git shows one file at a time. A layer that one side moved to another file can be there twice after a merge, or not at all. An id that is
  there twice is an error when the folder is read.
- When two branches give the same name to the files of two new screens, that is a conflict too.
- GitHub does not run merge drivers. When it reports a conflict, merge on your computer.
