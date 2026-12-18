# The CanvasDeck film

The 2:50 film shows the built CanvasDeck frontend in Chrome. Playwright captures the interface at 3200 × 1800, the same shape as the film, so every scene shows the whole window. Remotion handles the pointer, typing and captions. A narrator reads the captions. The final video is 2560 × 1440 at 30 fps. There are six chapters: Canvas readiness, states, the command line and MCP, safe changes, building components, and development and staging sites. [STORYBOARD.md](STORYBOARD.md) lists every scene with its caption and timestamp.

**The Claude responses are simulated.** [The capture script](capture.mjs) supplies fixed responses in place of the desktop backend. It blocks network requests. The readiness report and the terminal output come from the real `canvasdeck-check` binary, which runs on the sample project in [site/](site). CanvasDeck renders the drafts, states, fixes, diffs and portability checks. The capture closes the export dialogs without writing any files.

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

Use Node.js 22+, Google Chrome, FFmpeg with libx264 and AAC, and a built `canvasdeck-check` (`cargo build --manifest-path src-tauri/Cargo.toml`). Set `CANVASDECK_CHECK` if the binary is elsewhere. The captures use Windows fonts. Set `FFMPEG` to the executable path if it is outside your PATH.

Start at the repository root and run these commands in PowerShell.

```powershell
npm ci
npm run build
cd film
npm ci
npm run render
```

The render script captures the frontend and produces the MP4 and a looping GIF of the readiness chapter in `out/`. For a quick check, run `node capture.mjs` followed by `node render.mjs 10 45 80` to render frames at those seconds. The README screenshots come from `out/frames/`: `report.png` (readiness), `states.png`, `apply.png`, `transfer.png`, `before.png`, `placed.png` (after) and `edited.png` (editor).

## Narration

The recorded lines are in [voice/](voice), so a normal render needs no network. After changing a caption, record it again before rendering. This needs Python with `edge-tts`, and it sends the caption text to Microsoft's speech service.

```powershell
pip install edge-tts
npm run voice
```

## Edit

- [capture.mjs](capture.mjs) drives the built UI section by section and saves each still with the positions of the elements the pointer visits. A section that fails is reported by name, and the other sections still run.
- [scenes.mjs](scenes.mjs) is the film as data: stills, pointer targets, clicks and captions for each scene. Scenes stretch to fit the spoken lines.
- [say.mjs](say.mjs) records the narration and holds the voice, its speed and the spoken spellings.
- [index.jsx](index.jsx) renders scenes, title and chapter cards, the terminal and MCP pages, and the pointer.
- [timing.mjs](timing.mjs) derives the runtime and click cues from the scenes.
- [score.mjs](score.mjs) synthesizes the original stereo track and interaction sounds at 48 kHz.
- [render.mjs](render.mjs) sends lossless PNG frames to FFmpeg and lowers the music under the voice. After changing only the score or GIF cut, reuse `out/silent.mp4` with `node render.mjs finish`.
