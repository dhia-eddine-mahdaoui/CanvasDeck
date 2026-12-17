#!/bin/sh
set -eu
cd /opt/drupal
drush() {
  vendor/bin/drush --root=/opt/drupal/web "$@"
}

db=/opt/drupal/data/site.sqlite
if [ ! -f "$db" ]; then
  install -d -o www-data -g www-data /opt/drupal/data
  drush site:install minimal --yes --locale=en --site-name="CanvasDeck" \
    --db-url="sqlite://localhost/$db" \
    --account-pass="$(php -r 'echo bin2hex(random_bytes(32));')" >/dev/null 2>&1 || {
      echo "Drupal installation failed. Recreate the sandbox after checking dependencies." >&2
      exit 1
    }
fi
drush cache:rebuild
drush en language locale content_translation config_translation -y
drush en canvas -y
if ! drush config:get language.entity.ar id >/dev/null 2>&1; then
  drush language:add ar
fi
drush theme:enable field_notes -y
drush config:set system.theme default field_notes -y
drush cache:rebuild
chown -R www-data:www-data /opt/drupal/data web/sites/default/files
echo "CanvasDeck ready"; exec apache2-foreground
