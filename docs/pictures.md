# Pictures and PowerPoint

Export frames as images, as a PDF or as a presentation.

## Export an image

1. Select a frame.
2. Click **Export** in the menu of the design.
3. Choose **PNG**, **PNG, twice the size** or **PDF**. For other formats and sizes, choose **JPG, WebP or another size**.

To export several frames at once, choose **All pages, or some of them**.

**Note:** PNG, JPG, WebP and PDF are made by Chrome. If you run blooddesign on your own computer, install Chrome or Chromium.

## Export a drawing

Select a drawing, open **Export** and choose **SVG**.

## Export a presentation

1. Open **Export** and choose **All pages, or some of them**.
2. Choose **PowerPoint**.
3. Choose the frames, and click **Export**.

Each frame becomes a slide. Texts and boxes stay editable, and drawings become pictures.

![Four slides of the travel app, opened in LibreOffice](../changelogs/pictures/powerpoint.png)

- All slides have one size. A frame of another size is made to fit.
- Live frames, blur and inner shadows are left out. After the export, a line says what is missing.
- The typefaces are not in the file. They have to be on the computer that opens it.

## From a terminal

```sh
blooddesign look DESIGN NODE -o screen.png
```
