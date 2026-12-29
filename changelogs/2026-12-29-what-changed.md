# See what changed, and choose

29 December 2026

You can now see what is different between two versions of a design, and take back only what you miss.

![A screen of a travel app before and after, with lines around the layers that changed, and the old and the new value of one of them](pictures/what-changed.png)

- In "Versions", each version has "Compare with now". You can also compare two versions with each other.
- A list names the screens, components and values that are new, gone or changed. A screen shows before and after, side by side or with a slider, and changed layers have a line around them.
- Pick a layer to see its old and its new values. "Bring back" takes a layer, a screen, a component or a value from the old version. What it needs comes along, all else stays, and one step undoes it.
- When `blooddesign sync` finds that the folder and the design changed the same, the page now shows both sides and how it was before. Choose "Keep ours" or "Take theirs" for each, and `sync` goes on.

It works on a phone, in light and dark, and with the keyboard.

Known limits: only people who may edit the design can choose, not a key. For more than 500 conflicts at once, use `sync --take folder` or `sync --take design`. Two designs that are larger than 12 MB together show their values without pictures.
