# Clear words when a connection fails

28 December 2026

A page that waits for the server no longer waits for ever.

- Each request has a time limit. A page that gets no data for 20 seconds says that the server did not answer in time. Large designs on a slow connection still load, because the time starts again with each part that arrives.
- Uploads get more time the larger they are, and actions that depend on another service, such as a payment, up to 100 seconds.
- Where a page could not load, it says why and has a button “Try again”. That goes for the home page, the screens of a design, the trash, the settings, shared links and the editor.
- A change in the editor that gets no answer is sent again after 20 seconds. The server keeps it once.
- The home page shows the drop of the logo in the middle while it loads, as the editor does.
- On a phone, the tabs of the settings no longer lie under the button of the panel.
