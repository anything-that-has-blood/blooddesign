# Phone, tablet and desktop

Give a frame a version for a phone and one for a tablet. They show the same layers, follow each change of the desktop frame, and keep only what is different.

![The same page for desktop, phone and tablet, side by side](../changelogs/pictures/sizes.png)

## Add a version

1. Select a desktop frame.
2. In **Design**, go to **Sizes** and click **Add** phone or tablet.

The version appears beside the frame, arranged for its width.

## Change something at one size

Select a layer in the phone or tablet version and change it. The change stays at that size, and everything else still follows the desktop frame. You can also hide a layer at one size only.

While a version is selected, the panel shows how many things are different, and what you can do with them:

- **Use on all sizes** brings the changes to every size.
- **Back to Desktop** removes them.
- **Fit new layers** arranges layers that you added to the desktop frame since then. What you changed by hand stays.

## Export

As HTML or React, a frame with its versions becomes one responsive page with `@media` rules. [Export the code](export-code.md) of the desktop frame, and it includes the others.
