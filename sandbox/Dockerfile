FROM drupal:11-apache

WORKDIR /opt/drupal
RUN COMPOSER_ALLOW_SUPERUSER=1 composer require --no-interaction --no-progress \
    drupal/canvas:^1 drush/drush:^13 --with-all-dependencies
COPY sample/theme/ web/themes/custom/field_notes/
COPY sandbox/setup.sh /usr/local/bin/setup-sandbox
RUN sed -i 's/\r$//' /usr/local/bin/setup-sandbox && chmod 755 /usr/local/bin/setup-sandbox
CMD ["setup-sandbox"]

