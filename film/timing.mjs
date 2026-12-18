import { scenes, total } from './scenes.mjs'
export { lines } from './scenes.mjs'
export const fps = 30,
  seconds = total
// Interaction sounds in the score follow the pointer clicks.
export const clicks = scenes.flatMap((s) =>
  (s.ptr || []).filter((p) => p[2]).map((p) => +(s.start + p[0]).toFixed(3)),
)
export const chapters = scenes
  .filter((s) => s.kind === 'chapter' || s.kind === 'title' || s.kind === 'end')
  .map((s) => s.start)
export const typing = scenes
  .filter((s) => s.wipe)
  .map((s) => [s.start + s.wipe.a, s.start + s.wipe.b])
