# CanvasDeck walkthrough

This 45-second Remotion composition recreates the desktop UI in React. The flow follows the Summit test project and the [Field Notes sample](../sample/theme). The stills in the [main README](../README.md) are captures from the Windows app.

| Time | Action |
| --- | --- |
| 0:00 | See the workshop announcement in context. |
| 0:04 | Start an event card from a brief, edit its title and reuse a project class. |
| 0:15 | Find Field Notes on a development site. |
| 0:20 | Drag the workshop between episodes. Switch between the original and draft, then try a 390 px viewport. |
| 0:37 | Return to the component and export a new folder. |

## Render

Use Node.js 22+, Google Chrome and FFmpeg with libx264 and AAC. The layout uses Windows fonts including Segoe UI and Georgia. Set the `FFMPEG` environment variable if the executable is outside your PATH.

From this directory, run the following commands.

```powershell
npm ci
node render.mjs 6 23 28 35
npm run render
```

The first render command saves four stills for a framing check. The second writes the complete MP4 and the looping placement comparison GIF to `out/`. Copy the reviewed files to [docs/media](../docs/media) to update the README.

## Edit

- [index.jsx](index.jsx) contains the UI, captions, camera positions and cursor paths. All times are in seconds. The example site address is illustrative. Rendering runs locally without connecting to a Drupal site.
- [timing.mjs](timing.mjs) holds the frame rate, runtime and click cues.
- [score.mjs](score.mjs) synthesizes an original stereo track and interaction sounds at 48 kHz. The music runs at 96 BPM. There are no external audio samples.
- [render.mjs](render.mjs) bundles the composition, seeks the Remotion player in Chrome and pipes frames to FFmpeg. After changing only the score or GIF cut, reuse `out/silent.mp4` with `node render.mjs finish`.
