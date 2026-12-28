# Командная игра

[Ведущий](host-guide.md) · [Команда](team-guide.md) · [Состояния](game-state-machine.md) · [Хранение](database.md) · [Протокол](realtime-protocol.md) · [Доступ](security.md) · [Тесты](testing.md) · [Релиз](deployment.md)

## Аудит и решение

База разработки — 183f388. В исходной версии Next.js 14 App Router обслуживал обычную игру, административную студию и API. Обычная игра хранит порядок в браузере, получает ответ через защищённый POST /api/reveal и управляет плеером локально. Перенос этого состояния на телефон ведущего не обеспечил бы восстановление очереди.

В Docker сгенерированный standalone server.js заменён точкой входа scripts/serve.cjs. Она запускает Next и принимает WebSocket Upgrade на /team-ws на том же HTTP-порту. Сборка включает .next без кэша, конфигурацию Next, scripts, общий модуль сессий и уже используемые node_modules. Для разработки используйте npm run dev, после npm run build — npm start. Прямой next dev или next start обойдёт обработчик игры.

У браузеров встроенный WebSocket. На сервере ws позволяет принять Upgrade и контролировать размер сообщений, heartbeat и порядок регистрации. От Socket.IO потребовались бы отдельный клиент и протокол, а подтверждения после транзакции и восстановление из PostgreSQL всё равно нужны на уровне игры. Вторая новая зависимость qrcode.react строит SVG локально. QR и токены не отправляются внешним сервисам.

## Границы изменений

| Файлы | Что делают |
|---|---|
| app/admin/_components/AdminNav.tsx, app/admin/teams/{page,Workspace,Console,Directory,Round,shared}.tsx, types.ts, host.css | Вход из студии, каталог, команды, настройки, очередь и управление |
| app/buzzer/page.tsx, buzzer.module.css, app/display/page.tsx, display.module.css | Экран участника и телевизор |
| components/SegmentPlayer.tsx | Управление фрагментом по команде сервера в режиме remote. Обычный плеер сохраняет собственные кнопки |
| lib/useGame.ts, scripts/team-socket.cjs, scripts/team-engine.cjs | Переподключение, фильтрация данных, авторизация и правила |
| lib/auth.ts, lib/session.cjs, lib/session.d.cts | Общая проверка существующей подписи сессии и подписи приглашения |
| app/api/game/display/route.ts, app/api/audio/play/[id]/route.ts | Доступ телевизора к старым фрагментам без публикации оригинала |
| prisma/schema.prisma, prisma/migrations/20261226000000_team_game/migration.sql | Новые таблицы, ключи и индексы |
| package.json, package-lock.json, scripts/serve.cjs, next.config.mjs, Dockerfile, deploy/nginx/cinemusic-quiz.conf.example | Запуск и доставка |
| tests/teamEngine.test.ts, tests/team-socket.cjs, docs/team-game/ | Контрольные сценарии и инструкции |

## Ограничения

Один процесс и одна реплика app. Очередь входящих команд общая, так что массовые подключения и тяжёлые административные операции могут задержать другой зал. Административный каталог читает полную историю. При росте истории понадобятся пагинация и агрегаты. Для нескольких реплик сначала потребуется один упорядочивающий обработчик на сессию и рассылка подтверждённых изменений всем узлам. Локальные подключения и heartbeat не заменяют распределённое присутствие. Сейчас дополнительные сервисы не нужны.
