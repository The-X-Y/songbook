# The X&Y Songbook

A songbook and setlist app for The X&Y: your repertoire with chords, lyrics, capo and key, categories, setlists and a gig view that fits each song on one screen. It works offline once installed, and syncs between your devices.

**App address:** https://the-x-y.github.io/songbook/

## Using it
- **Songs:** add a song with **+ Song**. Chords go in sections (Verse, Chorus…). Press space between chords and the bar lines appear for you; press Return for a new line. Lyrics go in the Lyrics box.
- **Key** is worked out from the chords automatically. Use **Transpose** to try another key and **Save as new key** to keep it.
- **Categories:** create your own in **Settings**, tick them on each song, then filter the song list and setlist builder by them.
- **Setlists:** build them by tapping songs, or **Paste** a list of song names.
- **Gig view:** chords on the left, lyrics on the right, sized to fit the screen. Swipe or use Prev / Next.
- **Install on an iPad or phone:** open the address in Safari, tap Share, then Add to Home Screen, and sign in once.

## How it's built (for whoever looks after it)
- The app is a plain web page hosted free on GitHub Pages from this repository's main branch.
- Songs, setlists and categories are stored in a Firebase project (Firestore), which also handles sign-in. `config.js` points the app at that project.
- `firestore.rules` lists the email addresses allowed to use the app. Paste it into Firebase > Firestore > Rules when it changes.
- The source code is in `source/`. `app.js` at the top level is built from it with esbuild:
  `npx esbuild source/main.js --bundle --format=esm --minify --target=safari15 --outfile=app.js`
- **Making changes:** the easiest way is to ask Claude. Connect this GitHub repository to Claude and describe what you'd like, for example "make the lyrics bigger in gig view" or "add a field for who sings lead".
