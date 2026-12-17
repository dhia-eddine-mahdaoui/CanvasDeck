# CanvasDeck local sandbox

From the CanvasDeck directory, run

```sh
docker build -f sandbox/Dockerfile -t canvasdeck-local .
docker run -d --name canvasdeck -p 127.0.0.1:8080:80 canvasdeck-local
docker logs -f canvasdeck
```

Once Apache starts, press Ctrl+C to leave the logs. Open [the site](http://127.0.0.1:8080/) or generate a private, one-time administrator link with

```sh
docker exec -u www-data canvasdeck vendor/bin/drush --uri=http://127.0.0.1:8080 user:login --no-browser
```

English is the default. Visit [/ar](http://127.0.0.1:8080/ar) to check right-to-left layout. Arabic interface translations depend on access to Drupal's translation service. Translate content separately.

The container stores SQLite outside the web root and includes a build-time copy of Field Notes. Stop and resume with `docker stop canvasdeck` and `docker start canvasdeck`. Removing the container discards its data. Rebuild and use a fresh container to pick up theme changes. The base image and Composer constraints allow updates across builds.

## Verify the installation

Wait for `CanvasDeck ready` before bootstrapping Drupal from a second process.
Run `sh sandbox/check.sh` from the repository root. Pass the container name
as an argument if you changed it. The check reads Canvas configuration and
renders the teaser through Drupal without optional metadata.

The initial smoke run used Drupal 11.5.1, Canvas 1.14.2 and Drush 13.8.1.
Drupal reported English and Arabic, Field Notes as the default theme and the
teaser enabled in Canvas. Rendering passed. The Arabic interface import skipped
some malformed translation strings. Saving translated drafts in the editor
still needs a separate test.
