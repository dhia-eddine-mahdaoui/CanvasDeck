# Creating and revising a Drupal component with Claude

The 62.5-second film uses the built CanvasDeck frontend in Chrome. Playwright captures the interface at 3600 × 2250. Remotion handles the framing, pointer, typing and captions. The final video is 2560 × 1440 at 30 fps.

**The Claude responses are simulated.** [The capture script](capture.mjs) supplies two fixed responses to the frontend and keeps the project in memory. It blocks network requests. CanvasDeck renders the drafts, switches tabs and handles the page interactions. The capture closes the export dialog without writing any files, then imports a local sample.

| Time | Action |
| --- | --- |
| 0:03 | Choose Anthropic and enter a Claude model ID. |
| 0:05 | Ask for a Lake Braies booking card that uses the theme’s `alpine-trip` class. |
| 0:12 | Ask for an editable meeting point and a new booking link label. |
| 0:18 | Check the sixth field, its value in the preview and its Twig expression. |
| 0:25 | Drop the revision between the episodes. Compare layouts and check the 390 px preview. |
| 0:39 | Review the two drafts and choose the revision for export. |
| 0:45 | Inspect six fields from an imported record release. |
| 0:50 | Change the format and mark the record as sold out. |
| 0:55 | Enter a 12-minute delay on the train departure board. |
| 0:59 | Change the gallery and admission rule on an exhibition listing. |

## Try the Claude workflow

For a live request, [configure Anthropic](../docs/guide.md#providers-and-assistants) and open the Summit folder. Under **Add component → Brief**, try this prompt.

> Create a Lake Braies boat trip card for 18 July. Use the alpine-trip theme class. Include the date, location and a booking link.

Review the first result, then enter the following under **Request a revision** and select **Suggest changes**.

> Add an editable meeting point: Boathouse at 06:30. Rename the link to “Book the sunrise trip”.

A live revision sends the request and the current component source to Anthropic. CanvasDeck opens the response as a separate draft. The examples in the film use the [sample Twig structure](summit/components/field-trip/field-trip.twig). Live results will vary.

## Try the Alpine edition

Open the [Summit folder](summit) as a trusted local project in CanvasDeck. In **Components**, open **Field trip** as a draft. Choose **Try on page → Load page**, select [field-notes.html](summit/field-notes.html) and load the snapshot. Drag the draft between the two episodes. No running Drupal site or provider account is required.

The [theme stylesheet](summit/global.css) supplies the photography and typography in both the desktop sample and the film. The [field-trip component](summit/components/field-trip) includes editable examples. The episode markup adapts a Drupal-rendered Field Notes page for this demo. The reservation link is a placeholder.

### Photography

The sample uses these photographs from [Unsplash](https://unsplash.com/license).

- [Lakeside boathouse](https://images.unsplash.com/photo-1470770841072-f978cf4d019e) for the first episode
- [View from the rowboat](https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1) for the field trip
- [Night sky over the mountains](https://images.unsplash.com/photo-1519681393784-d120267933ba) for the second episode

## Render

Use Node.js 22+, Google Chrome and FFmpeg with libx264 and AAC. The captures use Windows fonts. Set `FFMPEG` to the executable path if it is outside your PATH.

Start at the repository root and run these commands in PowerShell.

```powershell
npm ci
npm run build
cd film
npm ci
npm run render
```

The render script captures the frontend and produces the MP4 and looping GIF in `out/`. For a quick check, run `node capture.mjs` followed by `node render.mjs 6 16 18 31` to render selected frames. The screenshots for the README are `before.png`, `placed.png` and `edited.png` in `out/frames/`.

## Edit

- [capture.mjs](capture.mjs) drives the built UI and checks the draft count, new field and updated link label.
- [index.jsx](index.jsx) sets the camera, captions and pointer paths. The typing masks follow the text layout of the sample prompts.
- [timing.mjs](timing.mjs) holds the frame rate, runtime and click cues.
- [score.mjs](score.mjs) synthesizes the original stereo track and interaction sounds at 48 kHz.
- [render.mjs](render.mjs) sends lossless PNG frames to FFmpeg. After changing only the score or GIF cut, reuse `out/silent.mp4` with `node render.mjs finish`.
