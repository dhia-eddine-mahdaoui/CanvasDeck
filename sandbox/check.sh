#!/bin/sh
set -eu
# Run after the container prints "CanvasDeck ready".
docker exec -u www-data "${1:-canvasdeck}" vendor/bin/drush php:eval '
  $id = "sdc.field_notes.episode-teaser";
  $component = Drupal::config("canvas.component." . $id);
  $theme = Drupal::config("system.theme")->get("default");
  $languages = array_keys(Drupal::languageManager()->getLanguages());
  echo json_encode([
    "drupal" => Drupal::VERSION,
    "theme" => $theme,
    "languages" => $languages,
    "component" => $id,
    "enabled" => $component->get("status"),
  ], JSON_PRETTY_PRINT), PHP_EOL;
  if ($theme !== "field_notes" || !in_array("ar", $languages, true) ||
      !in_array("en", $languages, true) || !$component->get("status")) {
    throw new RuntimeException("Check theme, languages and Canvas discovery.");
  }
  $build = [
    "#type" => "component",
    "#component" => "field_notes:episode-teaser",
    "#props" => ["headline" => "Field Notes", "destination" => "/episodes/glacier-at-dawn"],
  ];
  $html = (string) Drupal::service("renderer")->renderInIsolation($build);
  if (!str_contains($html, "Field Notes") || !str_contains($html, "/episodes/glacier-at-dawn") ||
      str_contains($html, "episode-teaser__details")) {
    throw new RuntimeException("Unexpected teaser output.");
  }
  echo "Drupal render passed.", PHP_EOL;
'
