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
