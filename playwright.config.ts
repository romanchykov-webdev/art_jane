import { defineConfig, devices } from '@playwright/test';
import { BUYER_STATE } from './e2e/buyer-user';

/**
 * Свой адрес клиента у каждого проекта (доводка задачи 34). Лимит
 * better-auth считается по адресу и пути, а окно скользящее: счётчик
 * сбрасывается только после 10 секунд тишины на пути. В общем прогоне все
 * проекты ходили с одного `127.0.0.1`, тишины не бывало, и запросы
 * `/api/auth/get-session` (их шлёт каждая загрузка страницы) за прогон
 * переваливали за 100 — после входа сессия получала 429, значок
 * вошедшего не появлялся. `next start` пришедший `x-forwarded-for` не
 * перезаписывает, better-auth берёт из него первый адрес. Адреса — из
 * диапазона для документации (`192.0.2.0/24`, RFC 5737); лимит остаётся
 * настоящим, но у каждого проекта свой.
 */
function clientIp(n: number) {
    return { extraHTTPHeaders: { 'x-forwarded-for': `192.0.2.${n}` } };
}

export default defineConfig({
    // Спеки Playwright держим отдельно от src/: у vitest свой раннер, и в
    // vitest.config.ts этот каталог явно исключён.
    testDir: './e2e',

    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 0,
    reporter: process.env.CI ? 'html' : 'list',

    // Спред, а не `workers: undefined`: в tsconfig включён
    // exactOptionalPropertyTypes, при котором undefined в необязательное
    // поле передать нельзя — его нужно просто не указывать.
    ...(process.env.CI ? { workers: 1 } : {}),

    use: {
        baseURL: 'http://localhost:3000',
        trace: 'on-first-retry',
    },

    // Гость и покупатель (задача 24). `chromium` — гость, как раньше; спеки
    // под входом лежат в `e2e/buyer/`, он их не берёт. `buyer` идёт со
    // входом тестового покупателя, которого перед прогоном регистрирует
    // `setup`, а после удаляет `teardown` (`e2e/buyer-user.ts`).
    projects: [
        {
            name: 'chromium',
            use: { ...devices['Desktop Chrome'], ...clientIp(1) },
            testIgnore: [
                /buyer\//,
                /auth-dialog\.spec\.ts$/,
                /profile\.spec\.ts$/,
                /panel\.spec\.ts$/,
                /panel-form\.spec\.ts$/,
                /panel-schedule\.spec\.ts$/,
                /panel-drafts\.spec\.ts$/,
                /panel-social\.spec\.ts$/,
                /panel-spin\.spec\.ts$/,
            ],
        },
        // Панель владельца (задача 34) — со своим владельцем `e2e-…` и
        // ролью `ADMIN`, после `setup`: тот перед регистрацией удаляет всех
        // `e2e-%` и снёс бы владельца посреди прогона. Покупателя для
        // сценария 2 берёт у `setup` (`BUYER_STATE`).
        {
            name: 'panel',
            testMatch: /panel\.spec\.ts$/,
            use: { ...devices['Desktop Chrome'], ...clientIp(2) },
            dependencies: ['setup'],
        },
        // Профиль (задача 30) — со своим покупателем, а не общим `buyer`:
        // спек нажимает «Выйти» и опустошает избранное и корзину (решение
        // владельца 17 декабря). Как `auth` — после `setup`, который иначе
        // снёс бы покупателя спека вместе со всеми `e2e-%`.
        {
            name: 'panel-form',
            testMatch: /panel-form\.spec\.ts$/,
            use: { ...devices['Desktop Chrome'], ...clientIp(7) },
            dependencies: ['setup'],
        },
        // Дата выхода и «Править категории» (задача 36) — свои владелец и
        // покупатель `e2e-…`, после `setup` по той же причине.
        {
            name: 'panel-schedule',
            testMatch: /panel-schedule\.spec\.ts$/,
            use: { ...devices['Desktop Chrome'], ...clientIp(8) },
            dependencies: ['setup'],
        },
        // Черновики (задача 37) — свой владелец `e2e-…`, после `setup` по
        // той же причине.
        {
            name: 'panel-drafts',
            testMatch: /panel-drafts\.spec\.ts$/,
            use: { ...devices['Desktop Chrome'], ...clientIp(9) },
            dependencies: ['setup'],
        },
        // Ссылки на публикации (задача 38) — свой владелец `e2e-…`, после
        // `setup` по той же причине.
        {
            name: 'panel-social',
            testMatch: /panel-social\.spec\.ts$/,
            use: { ...devices['Desktop Chrome'], ...clientIp(10) },
            dependencies: ['setup'],
        },
        // Съёмка 360° (задача 39) — свой владелец `e2e-…`, после `setup` по
        // той же причине.
        {
            name: 'panel-spin',
            testMatch: /panel-spin\.spec\.ts$/,
            use: { ...devices['Desktop Chrome'], ...clientIp(11) },
            dependencies: ['setup'],
        },
        {
            name: 'profile',
            testMatch: /(?<!buyer\/)profile\.spec\.ts$/,
            use: { ...devices['Desktop Chrome'], ...clientIp(3) },
            dependencies: ['setup'],
        },
        // Окно входа (задача 29) — гостем, но после `setup`: спек заводит
        // своих `e2e-…@example.test`, а `setup` перед регистрацией удаляет
        // всех по шаблону и снёс бы их посреди прогона. Зависимость ставит
        // спек после `setup`, а `teardown` — после спека.
        {
            name: 'auth',
            testMatch: /auth-dialog\.spec\.ts$/,
            use: { ...devices['Desktop Chrome'], ...clientIp(4) },
            dependencies: ['setup'],
        },
        {
            name: 'setup',
            testMatch: /buyer\.setup\.ts$/,
            use: clientIp(5),
            teardown: 'teardown',
        },
        {
            name: 'teardown',
            testMatch: /buyer\.teardown\.ts$/,
        },
        {
            name: 'buyer',
            testMatch: /buyer\/.*\.spec\.ts$/,
            use: {
                ...devices['Desktop Chrome'],
                ...clientIp(6),
                storageState: BUYER_STATE,
            },
            dependencies: ['setup'],
        },
    ],

    webServer: {
        // Именно build + start, а не `next dev`: во-первых, это ближе к тому,
        // что увидит покупатель, во-вторых, CI больше нигде не запускает
        // `next build` — то есть смок заодно ловит поломку сборки.
        command: 'npm run build && npm run start',
        url: 'http://localhost:3000',
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
    },
});
