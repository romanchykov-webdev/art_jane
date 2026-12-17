import { defineConfig, devices } from '@playwright/test';
import { BUYER_STATE } from './e2e/buyer-user';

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
            use: { ...devices['Desktop Chrome'] },
            testIgnore: [
                /buyer\//,
                /auth-dialog\.spec\.ts$/,
                /profile\.spec\.ts$/,
            ],
        },
        // Профиль (задача 30) — со своим покупателем, а не общим `buyer`:
        // спек нажимает «Выйти» и опустошает избранное и корзину (решение
        // владельца 17 декабря). Как `auth` — после `setup`, который иначе
        // снёс бы покупателя спека вместе со всеми `e2e-%`.
        {
            name: 'profile',
            testMatch: /(?<!buyer\/)profile\.spec\.ts$/,
            use: { ...devices['Desktop Chrome'] },
            dependencies: ['setup'],
        },
        // Окно входа (задача 29) — гостем, но после `setup`: спек заводит
        // своих `e2e-…@example.test`, а `setup` перед регистрацией удаляет
        // всех по шаблону и снёс бы их посреди прогона. Зависимость ставит
        // спек после `setup`, а `teardown` — после спека.
        {
            name: 'auth',
            testMatch: /auth-dialog\.spec\.ts$/,
            use: { ...devices['Desktop Chrome'] },
            dependencies: ['setup'],
        },
        {
            name: 'setup',
            testMatch: /buyer\.setup\.ts$/,
            teardown: 'teardown',
        },
        {
            name: 'teardown',
            testMatch: /buyer\.teardown\.ts$/,
        },
        {
            name: 'buyer',
            testMatch: /buyer\/.*\.spec\.ts$/,
            use: { ...devices['Desktop Chrome'], storageState: BUYER_STATE },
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
