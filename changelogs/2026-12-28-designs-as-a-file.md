# Designs as a file

28 December 2026

You can give whole designs to somebody who runs their own blooddesign.

- **Export** in the menu of a design saves it as a `.blooddesign` file. **Select** takes several designs into one file. In an open design it is under Export, "Design file, to edit elsewhere".
- The file has all pages, components and values, the phone and tablet versions, links and motion, the pictures and typefaces, and the design system. Comments, versions, shared links and names of people stay with you, and so do rules that your workspace wrote.
- **Import** in the list of designs brings such a file in, or drop it on the list. The designs are always new ones, so nothing that is there changes.
- Agents do both with `export_designs` and `import_designs`, which give a command for their shell.
- One file holds up to 50 designs and 36 MB of pictures and fonts.

Check that the licence of a typeface allows you to give its files to others.

Play is better, too:

- Links lead to frames on other pages of the design.
- A thin line shows for a moment where you can tap, when a screen opens and when you tap on something else.
- Links work as soon as a screen shows, and no longer wait for its fonts and pictures.
