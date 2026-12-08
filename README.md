# Threads Publisher

Основа сервиса генерации, согласования и публикации постов в Threads для независимых клиентов.

Для локального запуска создайте файл .env из .env.example, установите случайный шестнадцатеричный пароль PostgreSQL и выполните `docker compose up --build --wait`. Веб-приложение будет доступно на http://localhost:3000. Проверка с Node.js 24 запускается командой `npm run smoke`. Команда `docker compose down` сохраняет данные PostgreSQL.

GitHub Actions проверяет TypeScript и запуск Compose. После успешной проверки коммита в main Actions публикует образы веб-приложения и воркера в GHCR с тегом SHA коммита.

## Релизы

После успешного CI в `main` Release Please определяет следующую версию по Conventional Commits и обновляет релизный PR с `package.json`, `package-lock.json` и `CHANGELOG.md`. Влейте этот PR, когда будете готовы выпустить версию. Release Please создаст тег `vMAJOR.MINOR.PATCH` и GitHub Release, после чего тот же запуск Actions опубликует образы веб-приложения и воркера в GHCR с тегами версии и `latest`. Если публикация образов завершится ошибкой, перезапустите упавшие задания этого запуска.

Для создания релизных PR требуется настройка репозитория **Allow GitHub Actions to create and approve pull requests**. Release Please использует встроенный `GITHUB_TOKEN`. Проверки релизного PR могут требовать ручного одобрения запуска в GitHub.

[Архитектура и этапы реализации](docs/superpowers/specs/2026-12-08-threads-publisher-design.md)

## Вход и рабочие пространства

Заполните BETTER_AUTH_SECRET, BETTER_AUTH_URL, SMTP_URL и SMTP_FROM в файле .env. Для Passkeys нужен HTTPS или localhost. Первоначально и при обновлении схемы Better Auth запустите миграцию один раз.

```bash
docker compose build worker
docker compose run --rm worker node worker/migrate-auth.mjs
docker compose run --rm worker node worker/migrate-editorial.mjs
docker compose up --build --wait
```

На странице /account доступна регистрация с подтверждением почты. Создатель пространства получает права владельца. Владелец и администратор могут приглашать участников. Резервные коды TOTP хранятся в зашифрованном виде и погашаются при использовании.

## Черновики и предпросмотр

Откройте /posts и выберите рабочее пространство. Правка создаёт новую версию, которую нужно одобрить отдельно. Ссылку предпросмотра можно скопировать сразу после создания. Она открывает только выбранную версию, действует семь дней и отзывается в редакторе.
