# Amina Kids на Netlify и Cloudflare Workers

Основной канонический домен проекта — `https://amina-kids.mnegmatov0211.workers.dev` (Cloudflare Workers). На него указывают canonical/OG/JSON-LD, `public/robots.txt`, `public/sitemap.xml` и значение `VITE_SITE_URL` по умолчанию. На обоих хостингах задайте `VITE_SITE_URL=https://amina-kids.mnegmatov0211.workers.dev`, чтобы Netlify оставался рабочим вторым хостингом с теми же SEO-сигналами; при смене основного домена обновите это значение, `public/robots.txt`, `public/sitemap.xml` и статические метаданные в `index.html` одновременно.

Оба хостинга собирают один репозиторий. Netlify публикует `dist` и использует правила из `public/_redirects`. Workers публикует `dist-cloudflare`, где сборка удаляет `_redirects`, а Wrangler обслуживает прямые ссылки через SPA fallback. В обе сборки входит `public/_headers` с CSP; Cloudflare Worker дополнительно выставляет CSP и security-заголовки в коде для ответов, создаваемых Worker. Checkout на обоих хостингах отправляет POST на `/api/create-order`.

## Cloudflare Workers Builds

| Поле в Dashboard | Значение |
| --- | --- |
| Root directory | `/` (корень репозитория) |
| Build command | `npm run build:cloudflare` |
| Deploy command | `npx --no-install wrangler deploy --env=""` |
| Build variable | `NODE_VERSION=24` |

Имя существующего Worker в Dashboard должно совпадать с `name` в `wrangler.jsonc`. Сейчас в файле указано `amina-kids`. Если существующий Worker называется иначе, укажите его фактическое имя в конфигурации перед подключением Git. Параметры относятся к **Workers Builds**.

Для Netlify команда сборки `npm run build:netlify`, директория публикации `dist`, директория функций `netlify/functions`. Эти параметры уже заданы в `netlify.toml`.

## Переменные сборки и runtime

| Имя | Где задать | Значение |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Cloudflare Build / Netlify Builds | URL нужного проекта Supabase |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Cloudflare Build / Netlify Builds | Publishable key того же проекта |
| `VITE_TURNSTILE_SITE_KEY` | Cloudflare Build / Netlify Builds | Публичный ключ виджета для соответствующей среды |
| `VITE_SITE_URL` | Cloudflare Build / Netlify Builds | Публичный канонический URL сайта для canonical, Open Graph и JSON-LD. Основной домен — `https://amina-kids.mnegmatov0211.workers.dev`; задайте это значение для обоих хостингов. |
| `SUPABASE_URL` | Worker runtime / Netlify Functions | Тот же URL, что в `VITE_SUPABASE_URL` |
| `TURNSTILE_HOSTNAMES` | Worker runtime / Netlify Functions | Разрешённые имена хостов через запятую, без схемы, порта или пути |
| `SUPABASE_SERVICE_ROLE_KEY` | Worker secret / Netlify Functions secret | Service role key соответствующего проекта |
| `TURNSTILE_SECRET` | Worker secret / Netlify Functions secret | Секрет виджета, соответствующего site key |
| `ORDER_RATE_LIMIT_SECRET` | Worker secret / Netlify Functions secret | Случайный серверный секрет. Одинаковый на двух production-хостингах для общего лимита по IP, отдельный для тестовой среды |

У обоих production-хостингов должны быть один Supabase URL и ключи одного рабочего проекта. Изменения SQL для добавления Worker не требуются, если текущие `consume_order_rate_limit` и `create_order_secure` уже доступны серверному ключу.

В Cloudflare Turnstile добавьте фактические production-хосты в Hostname Management соответствующего виджета. В Turnstile и `TURNSTILE_HOSTNAMES` тестовой среды разрешайте только тестовые хосты. Текущий вход администратора использует пароль. Для Supabase Auth оставьте действующий production Site URL и добавьте точные URL обоих хостингов для потоков с перенаправлением, если они используются. Preview URL добавляются в allowlist тестового проекта.

## Изолированный preview

- Для Netlify задайте значения тестового проекта Supabase и тестового Turnstile в контекстах **Deploy Previews** и **Branch deploys**. Задайте production-значения только в **Production**, без общего значения для остальных контекстов. Для предсказуемого hostname можно использовать постоянную ветку тестирования.
- Для Cloudflare используйте Worker `amina-kids-preview` через окружение `preview`. Отключите автоматические сборки непроизводственных веток в настройках production Worker. Задайте build-переменные тестового проекта при локальной или CI-сборке preview, затем соберите `npm run build:cloudflare` и выполните `npx --no-install wrangler deploy --env preview`. Runtime-переменные и секреты задаются у отдельного preview Worker. Используйте его стабильный workers.dev hostname для Turnstile и тестового Supabase Auth.
- Перед сквозной проверкой проверьте, что URL проекта и публичный ключ в браузере соответствуют тестовому Supabase, а runtime Worker или Netlify Functions имеет серверные ключи этого же проекта. В тестовой базе должны быть действующие checkout RPC, схема каталога и тестовые данные администратора, товара, остатков и промокода.

В preview проверьте вход администратора, прямой переход и перезагрузку `/admin/orders` и страницы каталога. Оформите заказ с тестовым товаром и промокодом, проверьте пересчёт суммы и остатка, повтор запроса с прежним ID и ответ при достижении DB-лимита. Для `GET /api/create-order` ожидается JSON с HTTP 405, для штатного POST — JSON с результатом оформления или ошибкой проверки. На странице магазина проверьте CSP и успешную загрузку виджета.

Документация [Cloudflare Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/), [Cloudflare Worker variables](https://developers.cloudflare.com/workers/configuration/environment-variables/), [Netlify deploy contexts](https://docs.netlify.com/deploy/deploy-overview/) и [Supabase Auth redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls).

## Коллекции и «Собери образ»

Перед публикацией интерфейса примените к тестовому Supabase `supabase-collections-management.sql`, затем `supabase-shop-looks.sql`. Первая миграция опирается на существующие `supabase-product-collections.sql` и `supabase-home-collection-carousel.sql`. Загрузка и очистка файлов используют существующий bucket `product-images` и его администраторские политики из `supabase-storage-policies.sql` и `supabase-storage-admin-manage-policies.sql`.

Пока в базе нет опубликованных образов, на главной остаётся исходная подборка. После публикации первого образа витрина использует опубликованные данные Supabase и показывает активный образ первым.

## Стабилизация после PR №10–12

Порядок SQL для уже обновлённого магазина: сначала проверьте предыдущие зависимости по `supabase-tests/run-local-postgres.sh` и состояние схемы через `supabase-check-admin-schema.sql`. Для установки изменений PR №10–11 используйте порядок `supabase-product-collections.sql`, `supabase-home-collection-carousel.sql`, `supabase-collections-management.sql`, `supabase-shop-looks.sql`, `supabase-admin-delete-hardening.sql`, `supabase-audit-hardening-2026-12-15.sql`. Применяйте только недостающие шаги после проверки preview и резервной копии. Проверяйте, что анонимный пользователь не имеет EXECUTE на checkout и лимиты заказов, а публичные RPC каталога, промокодов, политики и приглашений к отзывам сохраняют предусмотренный доступ.

В админке TOTP подключается по желанию. Проверьте настройку на временном администраторе preview, затем подключите приложение владельца, сохраните независимый доступ к приложению и проверьте вход во втором браузере, оставив текущую сессию открытой. Экран админки запрашивает второй фактор у аккаунта с подтверждённым TOTP. Для обязательного AAL2 непосредственно на RPC, таблицах и Storage нужен отдельный согласованный этап с резервным способом доступа. В Supabase Auth после подтверждения проверьте закрытие самостоятельной регистрации, повышение минимума пароля с 6 символов и отключение неиспользуемого passwordless-входа. Leaked Password Protection оставьте как ограничение бесплатного тарифа.

Процедура резервного копирования и восстановления описана в [BACKUP-RECOVERY.md](BACKUP-RECOVERY.md).

Реальный Playwright-тест `e2e/preview-supabase.spec.ts` разрешает запись только в Amina Kids Preview при точном совпадении URL и `PREVIEW_PROJECT_REF`. Используйте одноразового администратора `qa-stabilization-*@example.test` и удалите его после прогона вместе с тестовым TOTP. Передавайте пароль и серверные ключи только через окружение тестового процесса. Требуется установленный Supabase CLI с доступом к preview, поскольку часть тестовых записей создаётся и удаляется точечными SQL-запросами. Проект preview в отдельной учётной записи или с новым project ref потребует явной правки предохранителя.
