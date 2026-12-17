# CanvasDeck

Compare a Field Notes episode teaser in English and Arabic before trying it in Drupal.

## Local inspector

Use Node.js 22 or later and Google Chrome. Run `npm ci` and `npm run build`, then open
`dist/index.html`. No server or site credentials are needed. Choose a language and
width, edit the draft and compare it with the original. Reset affects only the
selected language. Reloading discards both drafts.

The preview uses Twig.js and substitutes a static class for Drupal’s attributes
object. It reads the component schema, template, stylesheet and artwork at build
time. Rebuild after editing them. Drupal remains the authority on discovery,
validity, translation and rendering.

Run `npm test` to rebuild and check layout at 320, 390 and 1440 CSS pixels,
required inputs, escaping, optional duration, draft isolation and reset.
The browser check saves original and long-title screenshots under `evidence/`.
Set REVISION to a commit ID to label a run.

## Theme inventory

With Rust 1.83 or later, run these commands from this directory.

```sh
cargo test --offline --manifest-path inventory/Cargo.toml
cargo run --offline --manifest-path inventory/Cargo.toml -- theme
```

The CLI lists local manifests. It does not determine Canvas availability.
Use a trusted local theme directory and keep its files stable during the scan.

## Drupal acceptance checks

Follow the [isolated sandbox guide](sandbox/README.md). Confirm the active
theme and record installed versions. Look for Episode teaser under Audio.
Place two instances, edit one title, omit duration, save and reopen. Confirm
the other instance stayed unchanged. Check that a blank title blocks saving.
Test the episode link with a keyboard against a real local destination.

Enable translation for the relevant page and component field if supported.
Save a separate Arabic draft, reopen it and verify the English title is intact.
Record unsupported paths as untested. The local previews alone cannot verify
editorial translation or publication.
