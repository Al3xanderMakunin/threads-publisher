# Threads Publisher

Основа сервиса генерации, согласования и публикации постов в Threads для независимых клиентов.

Для локального запуска создайте файл .env из .env.example, установите случайный шестнадцатеричный пароль PostgreSQL и выполните `docker compose up --build --wait`. Веб-приложение будет доступно на http://localhost:3000. Проверка с Node.js 24 запускается командой `npm run smoke`. Команда `docker compose down` сохраняет данные PostgreSQL.

GitHub Actions проверяет TypeScript и запуск Compose. После успешной проверки коммита в main Actions публикует образы веб-приложения и воркера в GHCR с тегом SHA коммита.

[Архитектура и этапы реализации](docs/superpowers/specs/2026-12-08-threads-publisher-design.md)

AI co-author: Codex
