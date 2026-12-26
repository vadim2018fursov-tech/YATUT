# PULSE LIVE — минимальный bootstrap для YATUT-DEV

Статус: проект схемы для ревью. Это НЕ миграция и НЕ разрешение на применение. SQL ниже не запускался.

## Цель и границы

Подготовить минимальную DEV-схему, достаточную для проверки PULSE LIVE без переноса Production-данных и без развёртывания всех функций социальной сети.

- Целевой проект: `YATUT-DEV` / `arsneidymkshhwbhfedg`.
- Production `yqskwqahmkeiconsrhoy` используется только как read-only источник фактической структуры.
- Не переносить пользователей, посты, подписки, блокировки, чаты или другие строки.
- Не применять миграции, не развёртывать Edge Functions и не добавлять секреты без отдельного явного согласия.
- Не использовать платные функции/сервисы.

## Основание

Структура `blocks` и `follows` восстановлена из PostgreSQL catalog Production, а не придумана по клиентскому коду. Подробный read-only аудит записан в `PULSE_LIVE_DEV_BOOTSTRAP_READINESS.md`.

## Предлагаемый порядок

1. Создать минимальную таблицу `profiles` с полями, которые реально использует LIVE: `id`, `username`, `full_name`, `avatar_url`, `verified`. FK `profiles.id -> auth.users.id`. Отдельно проверить provisioning профиля для тестового пользователя; не копировать production users.
2. Создать `friendships(user_id, friend_id, created_at)` с составным PK и каскадными FK к `profiles(id)`. Это соответствует исходному bootstrap и LIVE visibility query.
3. Создать `blocks` и `follows` по точному Production contract ниже.
4. Создать private helper `private.users_blocked(uuid, uuid)` и RLS SELECT policies, если нужно сохранять тот же доступ к социальному графу в DEV.
5. Применить существующую LIVE migration `20261201000000_pulse_live_core.sql` только после отдельного одобрения. Она создаёт `pulse_live_streams`, `pulse_live_chat_messages`, visibility helper и chat RPC.
6. После schema verification — отдельное решение о DEV Edge Functions, LiveKit credentials и расписании. Production credentials не копировать.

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
