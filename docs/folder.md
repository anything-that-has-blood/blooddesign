# A design as a folder

`blooddesign` can keep a design as a folder of text files, so that it lies in Git beside the code. This page describes the form.
[`engine/folder.blood`](../engine/folder.blood) writes and reads it.

```
design/
  design.json                name, design system, pages with what lies on them, typefaces
  values.json                shared values, in their order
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

A picture is `/assets/3f9a0c.png` in a layer, which is the file `assets/3f9a0c.png` in the folder.

Comments, votes, chats, versions and names of people are never in a folder.

## Reading

Everything in a folder goes through the same checks as a drawing. A file that is missing or that no page names, an id that is there
twice, an instance without its component, a value that cannot be, a key that nobody knows and a mark of a merge such as `<<<<<<<`
are errors that say the file and the line. Names of files never lead out of the folder.

## Merging in Git

Git merges lines and does not know what a layer is. `blooddesign merge-file` merges by layer and property. Each person tells their own Git
about it once, and the repository says for which files:

```sh
git config merge.blooddesign.driver 'blooddesign merge-file %O %A %B %P'
```

```
# .gitattributes
design/**/*.json merge=blooddesign
```

- Changes of different layers, and of different properties of one layer, come together. When both sides changed the same property, or
  one took a layer away that the other one changed, there is a conflict: the file keeps our side and stays readable, and theirs lies in
  `.blooddesign/conflicts/`, which Git leaves out.
- Git shows one file at a time. A layer that one side moved to another file can be there twice after a merge, or not at all. An id that is
  there twice is an error when the folder is read.
- When two branches give the same name to the files of two new screens, that is a conflict too.
- GitHub does not run merge drivers. When it reports a conflict, merge on your computer.
