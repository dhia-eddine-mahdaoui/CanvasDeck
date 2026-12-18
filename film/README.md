# CanvasDeck walkthrough

This 45-second Remotion composition recreates the desktop UI in React. The flow follows the Summit test project and the [Field Notes sample](../sample/theme). The stills in the [main README](../README.md) are captures from the Windows app.

| Time | Action |
| --- | --- |
| 0:00 | See the Lake Braies booking card in context. |
| 0:04 | Start an event card from a brief, edit its title and reuse a project class. |
| 0:15 | Find Field Notes on a development site. |
| 0:20 | Drag the field trip between episodes. Switch between the original and draft, then try a 390 px viewport. |
| 0:37 | Return to the component and export a new folder. |

## Try the Alpine edition

Open the [Summit folder](summit) as a trusted local project in CanvasDeck. In **Components**, open **Field trip** as a draft. Choose **Try on page → Load page**, select [field-notes.html](summit/field-notes.html) and load the snapshot. Drag the draft between the two episodes. No running Drupal site or provider account is required.

The [theme stylesheet](summit/global.css) supplies the photography and typography in both the desktop sample and the film. The [field-trip component](summit/components/field-trip) includes editable examples. The episode markup adapts a Drupal-rendered Field Notes page for this demo. The waveform and play icons are decorative, and the reservation link is a placeholder.

### Photography

The sample uses these photographs from [Unsplash](https://unsplash.com/license).

- [Lakeside boathouse](https://images.unsplash.com/photo-1470770841072-f978cf4d019e) for the first episode and opening sequence
- [View from the rowboat](https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1) for the field trip
- [Night sky over the mountains](https://images.unsplash.com/photo-1519681393784-d120267933ba) for the second episode and closing sequence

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
