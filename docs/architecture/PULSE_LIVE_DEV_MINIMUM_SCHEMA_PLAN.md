# PULSE LIVE — минимальный bootstrap для YATUT-DEV

Статус: минимальная схема применена только в `YATUT-DEV` 2026-12-26. Production не изменялся. Этот документ теперь фиксирует фактический DEV bootstrap.

## Цель и границы

Подготовить минимальную DEV-схему, достаточную для проверки PULSE LIVE без переноса Production-данных и без развёртывания всех функций социальной сети.

- Целевой проект: `YATUT-DEV` / `arsneidymkshhwbhfedg`.
- Production `yqskwqahmkeiconsrhoy` используется только как read-only источник фактической структуры.
- Не переносить пользователей, посты, подписки, блокировки, чаты или другие строки.
- Не применять миграции, не развёртывать Edge Functions и не добавлять секреты без отдельного явного согласия.
- Не использовать платные функции/сервисы.

## Основание

Структура `blocks` и `follows` восстановлена из PostgreSQL catalog Production, а не придумана по клиентскому коду. Подробный read-only аудит записан в `PULSE_LIVE_DEV_BOOTSTRAP_READINESS.md`.

## Фактически применённый порядок

1. Созданы `profiles`, `friendships`, `blocks`, `follows` с FK/PK/CHECK и индексами. `profiles.id` ссылается на `auth.users(id)`; создан DEV-only trigger provisioning для новых Auth-пользователей. Существующие пользователи не переносились.
2. Создан `private.users_blocked(uuid, uuid)` с `search_path = ''`; RLS policies и grants настроены отдельно от RLS.
3. Применена PULSE LIVE core migration: `pulse_live_streams`, `pulse_live_chat_messages`, visibility/RPC, индексы и Realtime publication.
4. Дополнительной миграцией visibility helper перенесён из exposed `public` в `private`; чат RPC оставлен в `public`, поскольку клиент вызывает его через PostgREST.
5. DEV catalog, grants, RLS policies, migration history, Realtime publication и Supabase advisors проверены после применения.
6. Следующий отдельный этап — подготовка и развёртывание DEV Edge Functions/LiveKit secrets. Production credentials не копировать; платные функции не включать.

## Точный контракт blocks

- `blocker_id uuid NOT NULL`
- `blocked_id uuid NOT NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`
- PK `(blocker_id, blocked_id)`
- CHECK `blocker_id <> blocked_id`
- оба FK -> `profiles(id) ON DELETE CASCADE`
- индекс `(blocked_id, created_at DESC)`
- RLS включён, не FORCE
- policy `block participants read`: authenticated видит строку, если его uid — blocker или blocked.

## Точный контракт follows

- `follower_id uuid NOT NULL`
- `following_id uuid NOT NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`
- PK `(follower_id, following_id)`
- CHECK `follower_id <> following_id`
- оба FK -> `profiles(id) ON DELETE CASCADE`
- индекс `(following_id, created_at DESC)`
- RLS включён, не FORCE
- policy `follows readable`: authenticated видит строку, если нет блока между viewer и follower и нет блока между viewer и following.

## Функциональные зависимости и намеренные исключения

Production дополнительно содержит:
- BEFORE INSERT/UPDATE/DELETE `private.enforce_active_actor()` на обеих таблицах;
- AFTER INSERT/DELETE notification triggers на `follows`;
- вспомогательные функции профиля, уведомлений и состояния аккаунта.

Эти триггеры НЕ входят в минимальный PULSE LIVE bootstrap: они требуют отдельного набора приватных функций, таблицы уведомлений и всей логики аккаунтов. Их нельзя переносить частично или отключать в Production. В DEV они должны появиться только в отдельном полном social-graph bootstrap.

Для минимального LIVE теста Edge Functions используют service-role для серверных проверок отношений; клиентская мутация social graph не включается. Блокировки/подписки для сценариев теста должны быть подготовлены контролируемым способом в DEV после разрешения на схему. Никаких прямых клиентских INSERT/UPDATE/DELETE в таблицы отношений не добавлять.

## Критерии приёмки до запуска SQL

- [ ] Подтверждён DEV project ref перед каждым действием.
- [ ] `profiles` FK и профильный provisioning тестового пользователя определены.
- [ ] PK, CHECK, FK и индексы blocks/follows совпадают с Production contract.
- [ ] RLS включён; политики проверены на authenticated и anon.
- [ ] `private.users_blocked` имеет фиксированный search_path; PUBLIC/anon не получают EXECUTE; authenticated имеет только необходимый USAGE/EXECUTE.
- [ ] PULSE LIVE migration не требует ни одной несуществующей таблицы/колонки.
- [ ] Имена FK для LIVE PostgREST joins сохранены: `pulse_live_streams_host_user_id_fkey`, `pulse_live_chat_messages_author_id_fkey`.
- [ ] Проверены grants отдельно от RLS.
- [ ] Ни одна Production schema/data/function/secret не изменена.
- [ ] После применения — catalog checks, Supabase issues/advisors и runtime tests.

## Что не входит в этот план

- Полное восстановление всех 67 Production migration-history entries.
- Развёртывание всего ЯТУТ backend в пустой DEV.
- Production deployment, merge в `main`, перенос пользовательских данных.
- Создание/изменение Production Edge Functions или secrets.
- Платные Supabase branches, планы или LiveKit услуги.

## Решение, требуемое от владельца

После ревью этого плана можно отдельно разрешить только применение перечисленной минимальной схемы в `YATUT-DEV`. До такого подтверждения остаёмся в режиме чтения и подготовки.


## Результат применения — 2026-12-26

Целевой проект подтверждён перед DDL: `YATUT-DEV` / `arsneidymkshhwbhfedg`, PostgreSQL 17.12, `ACTIVE_HEALTHY`.

Миграции DEV:
- `20261226090607_yatut_dev_minimum_live_bootstrap`
- `20261226090610_pulse_live_core` (содержимое перенесено из прежнего файла core migration, чтобы порядок был после bootstrap)
- `20261226090634_pulse_live_private_visibility_helper`

Проверка после применения:
- Все 6 таблиц существуют и имеют RLS: `profiles`, `friendships`, `blocks`, `follows`, `pulse_live_streams`, `pulse_live_chat_messages`.
- Обе PULSE LIVE таблицы добавлены в `supabase_realtime`.
- PostgREST FK join имена сохранены: `pulse_live_streams_host_user_id_fkey`, `pulse_live_chat_messages_author_id_fkey`.
- Все шесть таблиц пусты; строк пользователей, социальных связей, эфиров и сообщений не создано и не перенесено.
- `anon` не имеет SELECT на profiles, USAGE на private schema или EXECUTE на LIVE RPC/helper. `authenticated` имеет SELECT по RLS и только нужные функции; прямые INSERT/UPDATE/DELETE на таблицах отношений и LIVE metadata не выданы.
- Все SECURITY DEFINER helpers имеют фиксированный пустой search_path. Visibility helper находится в `private`, не в exposed `public`.
- Auth profile trigger создан, но функционально не прогонялся через создание тестового Auth-пользователя.

Supabase advisors:
- Security: одно ожидаемое предупреждение для `public.send_pulse_live_chat_message(uuid,text)`. Это намеренно доступный только `authenticated` RPC для записи сообщений; он валидирует пользователя/доступ/длину текста, блокирует stream row, применяет rate limit, а прямые table writes закрыты. `anon` EXECUTE не имеет.
- Performance: только INFO о неиспользованных индексах на пустой DEV базе; это ожидаемо до появления тестовых данных.
- После переноса visibility helper из `public` в `private` предупреждение о публичном visibility oracle исчезло.

Что ещё НЕ проверено/НЕ сделано:
- Нет runtime теста создания/запуска эфира, поскольку Edge Functions и LiveKit ещё не развёрнуты/не настроены.
- Нет Deno typecheck/runtime test и нет реального тестового Auth пользователя.
- Не настроены GitHub Actions secrets и расписание.
- Не создавались LiveKit credentials, не включались платные услуги.
- Production project, Production schema/data/secrets, `main` и Production deployment не изменялись.

## Обновлённые критерии приёмки

- [x] DEV project ref подтверждён перед DDL.
- [x] `profiles` FK и provisioning trigger созданы; trigger execution test остаётся pending.
- [x] PK, CHECK, FK и индексы blocks/follows сверены с Production contract.
- [x] RLS включён; policies/grants catalog-verified для anon/authenticated.
- [x] Private helpers имеют фиксированный search_path; PUBLIC/anon не имеют EXECUTE; authenticated имеет необходимый USAGE/EXECUTE.
- [x] PULSE LIVE migration применена без отсутствующих table/column dependencies.
- [x] Имена FK для LIVE PostgREST joins сохранены.
- [x] Grants проверены отдельно от RLS.
- [x] Production schema/data/functions/secrets не изменялись.
- [x] Catalog checks, migration history и advisors выполнены.
- [ ] Runtime tests, Deno checks, Edge Function deployment и LiveKit test остаются следующим отдельным этапом.
