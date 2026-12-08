# Threads Publisher

Основа сервиса генерации, согласования и публикации постов в Threads для независимых клиентов.

Для локального запуска создайте файл .env из .env.example, установите случайный шестнадцатеричный пароль PostgreSQL и выполните `docker compose up --build --wait`. Веб-приложение будет доступно на http://localhost:3000. Проверка с Node.js 24 запускается командой `npm run smoke`. Команда `docker compose down` сохраняет данные PostgreSQL.

GitHub Actions проверяет TypeScript и запуск Compose. После успешной проверки коммита в main Actions публикует образы веб-приложения и воркера в GHCR с тегом SHA коммита.

## Релизы

После успешного CI в `main` Release Please определяет следующую версию по Conventional Commits и обновляет релизный PR с `package.json`, `package-lock.json` и `CHANGELOG.md`. Влейте этот PR, когда будете готовы выпустить версию. Release Please создаст тег `vMAJOR.MINOR.PATCH` и GitHub Release, после чего тот же запуск Actions опубликует образы веб-приложения и воркера в GHCR с тегами версии и `latest`. Если публикация образов завершится ошибкой, перезапустите упавшие задания этого запуска.

Для создания релизных PR требуется настройка репозитория **Allow GitHub Actions to create and approve pull requests**. Release Please использует встроенный `GITHUB_TOKEN`. Проверки релизного PR могут требовать ручного одобрения запуска в GitHub.

[Архитектура и этапы реализации](docs/superpowers/specs/2026-12-08-threads-publisher-design.md)

## Вход и рабочие пространства

Заполните `BETTER_AUTH_SECRET` и `BETTER_AUTH_URL` в файле `.env` и выберите способ [отправки писем](#отправка-писем). Для Passkeys нужен HTTPS или localhost. Первоначально и при обновлении схемы Better Auth запустите миграцию один раз.

```bash
docker compose build worker
docker compose run --rm worker node worker/migrate-auth.mjs
docker compose run --rm worker node worker/migrate-editorial.mjs
docker compose up --build --wait
```

На странице /account доступна регистрация с подтверждением почты. Создатель пространства получает права владельца. Владелец и администратор могут приглашать участников. Резервные коды TOTP хранятся в зашифрованном виде и погашаются при использовании.

## Отправка писем

По умолчанию используется SMTP. Укажите `SMTP_URL` и адрес отправителя в `SMTP_FROM`.

Если исходящие SMTP-порты недоступны, выберите Yandex Cloud Postbox через HTTPS на порту 443.

```dotenv
EMAIL_TRANSPORT=postbox
SMTP_FROM=noreply@example.com
POSTBOX_ACCESS_KEY_ID=
POSTBOX_SECRET_ACCESS_KEY=
```

Укажите идентификатор и секретную часть **статического ключа доступа** сервисного аккаунта с ролью `postbox.sender`. Используйте домен отправителя, подтверждённый в Postbox. В этом режиме `SMTP_URL` можно оставить пустым. При деплое передайте эти переменные в контейнеры `web` и `worker` и пересоздайте их. Для смены транспорта миграция базы не нужна. [Настройка Postbox](https://yandex.cloud/ru/docs/postbox/tutorials/send-emails-aws-sdk-js)

## Черновики и предпросмотр

Откройте /posts и выберите рабочее пространство. Правка создаёт новую версию, которую нужно одобрить отдельно. Ссылку предпросмотра можно скопировать сразу после создания. Она открывает только выбранную версию, действует семь дней и отзывается в редакторе.
