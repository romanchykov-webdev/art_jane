import { expect, test } from './fixtures';
import {
    type APIRequestContext,
    type Locator,
    type Page,
    type Request,
    type Response,
} from '@playwright/test';
import { randomBytes, randomUUID } from 'node:crypto';

import { deleteUsersByEmail } from './buyer-db';
import { newBuyerEmail } from './buyer-user';
import {
    setTheme,
    setWidth,
    shotsEnabled,
    STOREFRONT_WIDTHS,
    storefrontShot,
    THEMES,
} from './storefront-shots';

/**
 * Окно входа и регистрации (задача 29, лист `b47`). Сценарии 1–6 — из
 * задания, утверждены владельцем 16 декабря; тексты — по борду (ответы
 * владельца по ходу задачи).
 *
 * Пользователи — только `e2e-<случайное>@example.test`, и только те, что
 * завёл сам этот файл: уборка — по точным адресам, а не по шаблону, иначе
 * параллельный проект `buyer` лишился бы своего покупателя посреди
 * прогона.
 *
 * **Лимит better-auth** — три запроса за 10 секунд на путь с одного
 * адреса, и окно сдвигается с каждым запросом (`rate-limiter/index.mjs`).
 * В сборке `next start` он включён, а в общем прогоне его делят все спеки:
 * регистрирует и `buyer.setup.ts`, и `beforeAll` каждого нового процесса
 * (после падения Playwright поднимает процесс заново). Поэтому ответ 429
 * от настоящего сервера — не провал: тест ждёт, как человек, пока кнопка
 * откроется сама, и жмёт снова (`submitToServer`). Это заодно проверка
 * замка на настоящем ответе, а не только на подменённом (сценарий 3).
 */

// Ожидание лимита — до 10 секунд на попытку.
test.describe.configure({ timeout: 60_000 });

const createdEmails: string[] = [];

/** Покупатель с паролем — для неверного пароля, занятого адреса и входа. */
const existing = {
    email: newBuyerEmail(randomUUID()),
    password: randomBytes(18).toString('base64url'),
    name: 'E2E Auth',
};

const AUTH_PATH = {
    login: /\/api\/auth\/sign-in\/email/,
    register: /\/api\/auth\/sign-up\/email/,
} as const;

const MAX_ATTEMPTS = 4;

async function signUpViaApi(api: APIRequestContext, origin: string) {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        const response = await api.post('/api/auth/sign-up/email', {
            data: existing,
            // better-auth сверяет источник запроса с доверенными адресами.
            headers: { origin },
        });
        if (response.status() === 429) {
            const seconds = Number(response.headers()['x-retry-after'] ?? 10);
            await new Promise(done => setTimeout(done, seconds * 1000 + 250));
            continue;
        }
        expect(response.ok(), await response.text()).toBe(true);
        return;
    }
    throw new Error('лимит better-auth не отпустил регистрацию');
}

test.beforeAll(async ({ playwright, baseURL }) => {
    const api = await playwright.request.newContext({ baseURL: baseURL! });
    try {
        await signUpViaApi(api, baseURL!);
        createdEmails.push(existing.email);
    } finally {
        await api.dispose();
    }
});

test.afterAll(async () => {
    await deleteUsersByEmail(createdEmails);
});

async function openDialog(page: Page): Promise<Locator> {
    await page.goto('/ru');
    // Значок профиля в липком меню. Пока сессия читается в первый раз, на
    // его месте недоступная крутилка (`b47`, блок 7).
    const trigger = page.getByRole('button', { name: 'Профиль' }).first();
    await expect(trigger).toBeEnabled();
    await trigger.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    return dialog;
}

/**
 * Видимые тосты. Уходящий sonner держит в DOM ещё на время анимации с
 * `data-removed="true"`: после ожидания 429 тост «Слишком много попыток»
 * лежал рядом с новым, и проверка текста падала на двух элементах
 * (найдено в задаче 30, когда регистраций в прогоне стало больше).
 */
function toast(page: Page): Locator {
    return page.locator('[data-sonner-toast]:not([data-removed="true"])');
}

/** Запросы входа и регистрации, ушедшие со страницы. */
function watchAuthRequests(page: Page): Request[] {
    const sent: Request[] = [];
    page.on('request', request => {
        if (/\/api\/auth\/sign-(in|up)\/email/.test(request.url())) {
            sent.push(request);
        }
    });
    return sent;
}

/**
 * Отправляет форму на настоящий сервер и возвращает его ответ. На 429
 * ждёт, пока кнопка откроется (`exact` — запертая называется «Войти ·
 * 8 с»), и жмёт снова.
 */
async function submitToServer(
    page: Page,
    dialog: Locator,
    mode: keyof typeof AUTH_PATH
): Promise<Response> {
    const button = dialog.getByRole('button', {
        name: mode === 'login' ? 'Войти' : 'Зарегистрироваться',
        exact: true,
    });
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        await expect(button).toBeEnabled({ timeout: 15_000 });
        const [response] = await Promise.all([
            page.waitForResponse(AUTH_PATH[mode]),
            button.click(),
        ]);
        if (response.status() !== 429) return response;
    }
    throw new Error('лимит better-auth не отпустил за четыре попытки');
}

async function fillLogin(dialog: Locator, email: string, password: string) {
    await dialog.getByLabel('Электронная почта').fill(email);
    await dialog.getByLabel('Пароль', { exact: true }).fill(password);
}

test.describe('сценарий 1: неверный пароль и неизвестный адрес — одна ошибка', () => {
    test('по тексту ошибки не понять, есть ли адрес в базе', async ({
        page,
    }) => {
        const dialog = await openDialog(page);

        await fillLogin(dialog, newBuyerEmail(randomUUID()), 'whatever-123');
        expect((await submitToServer(page, dialog, 'login')).status()).toBe(
            401
        );
        await expect(toast(page)).toContainText('Неверная почта или пароль');
        await expect(toast(page)).toContainText(
            'Проверьте раскладку. Если вы заводили вход через Google — продолжите через Google.'
        );
        const unknownEmailText = await toast(page).last().textContent();

        await fillLogin(dialog, existing.email, 'wrong-password-1');
        expect((await submitToServer(page, dialog, 'login')).status()).toBe(
            401
        );
        await expect(toast(page).last()).toHaveText(unknownEmailText!);

        // Ошибся не человек в поле, а пара целиком: поля не краснеют, адрес
        // остаётся (`b47`, «Ответ сервера · тост»).
        const email = dialog.getByLabel('Электронная почта');
        await expect(email).toHaveValue(existing.email);
        await expect(email).not.toHaveAttribute('aria-invalid', 'true');
        await expect(dialog).toBeVisible();
    });
});

test.describe('сценарий 2: регистрация на занятый адрес', () => {
    test('ясная ошибка «адрес уже занят», а не «ошибка регистрации»', async ({
        page,
    }) => {
        const dialog = await openDialog(page);
        await dialog.getByRole('tab', { name: 'Регистрация' }).click();

        await dialog.getByLabel('Как вас называть').fill('Женя');
        await dialog.getByLabel('Электронная почта').fill(existing.email);
        await dialog.getByLabel('Пароль', { exact: true }).fill('another-pass');
        await dialog.getByLabel('Повтор пароля').fill('another-pass');
        expect((await submitToServer(page, dialog, 'register')).status()).toBe(
            422
        );

        await expect(toast(page)).toContainText('Этот адрес уже занят');
        await expect(toast(page)).toContainText(
            'Войдите — учётная запись уже есть.'
        );
        await expect(toast(page)).not.toContainText('Ошибка регистрации');
        await expect(dialog).toBeVisible();
    });
});

test.describe('сценарий 3: четвёртая попытка за 10 секунд (429)', () => {
    test('«слишком много попыток» с секундами из X-Retry-After, кнопка ждёт сама', async ({
        page,
    }) => {
        // Ответ лимита better-auth — слово в слово `rateLimitResponse` из
        // `rate-limiter/index.mjs`. Подменён, а не вызван настоящий: лимит
        // считается по адресу и пути, и три лишних входа подряд задели бы
        // соседние спеки.
        await page.route('**/api/auth/sign-in/email', route =>
            route.fulfill({
                status: 429,
                headers: {
                    'content-type': 'application/json',
                    'X-Retry-After': '2',
                },
                body: JSON.stringify({
                    message: 'Too many requests. Please try again later.',
                }),
            })
        );

        const dialog = await openDialog(page);
        await fillLogin(dialog, existing.email, existing.password);
        await dialog.getByRole('button', { name: 'Войти' }).click();

        await expect(toast(page)).toContainText('Слишком много попыток');
        await expect(toast(page)).toContainText(
            'Сервер ждёт 2 секунды. Кнопка откроется сама.'
        );
        await expect(toast(page)).not.toContainText('Неверн');

        const waiting = dialog.getByRole('button', { name: 'Войти · 2 с' });
        await expect(waiting).toBeDisabled();
        await expect(
            dialog.getByRole('button', { name: 'Войти · 1 с' })
        ).toBeDisabled();
        await expect(
            dialog.getByRole('button', { name: 'Войти', exact: true })
        ).toBeEnabled({ timeout: 4_000 });
    });
});

test.describe('сценарий 4: ошибки без сервера — под полем, без запроса', () => {
    test('вход: пустые поля, неверный адрес, короткий пароль', async ({
        page,
    }) => {
        const sent = watchAuthRequests(page);
        const dialog = await openDialog(page);
        const email = dialog.getByLabel('Электронная почта');
        const password = dialog.getByLabel('Пароль', { exact: true });
        const submit = dialog.getByRole('button', { name: 'Войти' });

        await submit.click();
        await expect(dialog).toContainText('Укажите адрес почты.');
        await expect(dialog).toContainText('Введите пароль.');
        await expect(email).toHaveAttribute('aria-invalid', 'true');
        await expect(password).toHaveAttribute('aria-invalid', 'true');
        // Курсор — в первое поле с ошибкой.
        await expect(email).toBeFocused();

        await fillLogin(dialog, 'jane@example', '1234567');
        // Исправленное поле перестаёт краснеть сразу, не дожидаясь отправки.
        await expect(email).not.toHaveAttribute('aria-invalid', 'true');
        await submit.click();
        await expect(dialog).toContainText('Похоже, в адресе опечатка.');
        await expect(dialog).toContainText('Пароль короче восьми знаков.');

        await expect(toast(page)).toHaveCount(0);
        expect(sent).toHaveLength(0);
    });

    test('регистрация: пароли не совпадают — под повтором пароля', async ({
        page,
    }) => {
        const sent = watchAuthRequests(page);
        const dialog = await openDialog(page);
        await dialog.getByRole('tab', { name: 'Регистрация' }).click();
        const submit = dialog.getByRole('button', {
            name: 'Зарегистрироваться',
        });

        await submit.click();
        await expect(dialog).toContainText('Напишите, как вас называть.');
        await expect(dialog).toContainText('Укажите адрес почты.');
        await expect(dialog).toContainText('Введите пароль.');
        await expect(dialog).toContainText('Повторите пароль.');

        await dialog.getByLabel('Как вас называть').fill('Женя');
        await dialog.getByLabel('Электронная почта').fill('jane@example.com');
        await dialog
            .getByLabel('Пароль', { exact: true })
            .fill('correct-horse');
        const confirm = dialog.getByLabel('Повтор пароля');
        await confirm.fill('correct-hors');
        await submit.click();

        await expect(confirm).toHaveAttribute('aria-invalid', 'true');
        await expect(confirm).toHaveAccessibleDescription(
            'Пароли не совпадают.'
        );
        await expect(toast(page)).toHaveCount(0);
        expect(sent).toHaveLength(0);
    });
});

test.describe('сценарий 5: успешный вход и регистрация', () => {
    test('вход — окно закрывается, «С возвращением!», значок вошедшего', async ({
        page,
    }) => {
        const dialog = await openDialog(page);
        await fillLogin(dialog, existing.email, existing.password);
        expect((await submitToServer(page, dialog, 'login')).ok()).toBe(true);

        await expect(dialog).toBeHidden();
        await expect(toast(page)).toContainText('С возвращением!');
        await expect(
            page.getByRole('link', { name: 'Профиль' }).first()
        ).toHaveAttribute('href', '/ru/profile');
    });

    test('регистрация — то же, с тостом новой учётной записи', async ({
        page,
    }) => {
        const email = newBuyerEmail(randomUUID());
        createdEmails.push(email);
        const password = randomBytes(18).toString('base64url');

        const dialog = await openDialog(page);
        await dialog.getByRole('tab', { name: 'Регистрация' }).click();
        await dialog.getByLabel('Как вас называть').fill('  Женя Тест ');
        await dialog.getByLabel('Электронная почта').fill(email);
        await dialog.getByLabel('Пароль', { exact: true }).fill(password);
        await dialog.getByLabel('Повтор пароля').fill(password);
        expect((await submitToServer(page, dialog, 'register')).ok()).toBe(
            true
        );

        await expect(dialog).toBeHidden();
        await expect(toast(page)).toContainText('Учётная запись создана');
        await expect(
            page.getByRole('link', { name: 'Профиль' }).first()
        ).toHaveAttribute('href', '/ru/profile');

        // Запись настоящая: профиль открывается под новой сессией и
        // показывает имя из «Как вас называть» — без пробелов по краям.
        await page.goto('/ru/profile');
        await expect(page).toHaveURL('/ru/profile');
        await expect(
            page.getByText('Женя Тест', { exact: true })
        ).toBeVisible();
    });
});

test.describe('сценарий 6: переключение вкладок не стирает почту', () => {
    test('адрес переходит со входа в регистрацию и обратно', async ({
        page,
    }) => {
        const dialog = await openDialog(page);
        await dialog.getByLabel('Электронная почта').fill('jane@example.com');

        await dialog.getByRole('tab', { name: 'Регистрация' }).click();
        await expect(dialog.getByLabel('Как вас называть')).toBeVisible();
        await expect(dialog.getByLabel('Электронная почта')).toHaveValue(
            'jane@example.com'
        );

        await dialog.getByLabel('Электронная почта').fill('jane@example.it');
        await dialog.getByRole('tab', { name: 'Вход' }).click();
        await expect(dialog.getByLabel('Как вас называть')).toHaveCount(0);
        await expect(dialog.getByLabel('Электронная почта')).toHaveValue(
            'jane@example.it'
        );
    });
});

/**
 * Окно входа не должно закрываться, когда человек уходит с вкладки
 * браузера и возвращается (задача 23, доводка 13 декабря, пункт 4).
 *
 * При возврате на вкладку better-auth заново спрашивает сессию, и у гостя
 * `isPending` снова становится `true`: в `query.mjs` он равен
 * `currentValue.data === null`, а у гостя данных нет. Раньше
 * `auth-dialog.tsx` в этот момент подменял всё крутилкой — окно
 * размонтировалось, набранное в полях пропадало.
 */
test('окно входа переживает возврат на вкладку', async ({ page }) => {
    const dialog = await openDialog(page);

    const email = dialog.locator('#login-email');
    await email.fill('jane@example.com');

    // Возврат на вкладку: better-auth слушает `visibilitychange` при
    // `visibilityState === 'visible'`. Перезапрос сессии — два ответа:
    // сначала сам `get-session`, потом повторный запрос хука сессии, во
    // время которого `isPending` и становится `true`.
    let sessionResponses = 0;
    page.on('response', response => {
        if (response.url().includes('/api/auth/get-session')) {
            sessionResponses += 1;
        }
    });
    await page.evaluate(() => {
        document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(() => sessionResponses).toBeGreaterThanOrEqual(2);

    // Окно при ошибке появляется снова (`isOpen` живёт выше), а набранное
    // — нет: поле размонтировалось вместе с формой.
    await expect(dialog).toBeVisible();
    await expect(email).toHaveValue('jane@example.com');
});

// ─── снимки ────────────────────────────────────────────────────────────

test.describe('снимки для сверки с b47 и b29', () => {
    test.skip(!shotsEnabled(), 'только при E2E_SHOTS');

    test('окно во всех состояниях, значок в шапке, «Фото / 360°» — 1440, 834, 390, обе темы', async ({
        page,
    }) => {
        test.setTimeout(600_000);

        // `waitForNetwork: false` — для кадра с задержанным ответом сервера:
        // `storefrontShot` ждёт `networkidle`, а висящий запрос его не даст.
        const both = async (name: string, waitForNetwork = true) => {
            for (const theme of THEMES) {
                await setTheme(page, theme);
                if (waitForNetwork) {
                    await storefrontShot(page, `${name}-${theme}`, {
                        full: false,
                    });
                } else {
                    await page.waitForTimeout(600);
                    await page.screenshot({
                        path: `${process.env.E2E_SHOTS}/${name}-${theme}.png`,
                    });
                }
            }
            await setTheme(page, 'light');
        };

        for (const width of STOREFRONT_WIDTHS) {
            await setWidth(page, width);

            // Вход и регистрация в покое.
            let dialog = await openDialog(page);
            await both(`login-${width}`);
            await dialog.getByRole('tab', { name: 'Регистрация' }).click();
            await both(`register-${width}`);

            // Ошибки под полями.
            await dialog.getByLabel('Как вас называть').fill('Женя');
            await dialog.getByLabel('Электронная почта').fill('jane@example');
            await dialog
                .getByLabel('Пароль', { exact: true })
                .fill('correct-horse');
            await dialog.getByLabel('Повтор пароля').fill('correct-hors');
            await dialog
                .getByRole('button', { name: 'Зарегистрироваться' })
                .click();
            await both(`errors-${width}`);

            // Отправка: ответ сервера задержан, кнопка занята.
            let release: () => void = () => {};
            await page.route('**/api/auth/sign-in/email', async route => {
                await new Promise<void>(done => (release = done));
                await route.fulfill({
                    status: 401,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        code: 'INVALID_EMAIL_OR_PASSWORD',
                        message: 'Invalid email or password',
                    }),
                });
            });
            dialog = await openDialog(page);
            await fillLogin(dialog, 'jane@example.com', 'password-1');
            await dialog.getByRole('button', { name: 'Войти' }).click();
            await expect(
                dialog.getByRole('button', { name: 'Входим…' })
            ).toBeDisabled();
            await both(`pending-${width}`, false);

            // Ответ сервера тостом.
            release();
            await expect(toast(page)).toContainText('Неверная почта');
            await both(`server-${width}`);
            await page.unroute('**/api/auth/sign-in/email');

            // Три попытки кончились.
            await page.route('**/api/auth/sign-in/email', route =>
                route.fulfill({
                    status: 429,
                    headers: {
                        'content-type': 'application/json',
                        'X-Retry-After': '30',
                    },
                    body: JSON.stringify({
                        message: 'Too many requests. Please try again later.',
                    }),
                })
            );
            dialog = await openDialog(page);
            await fillLogin(dialog, 'jane@example.com', 'password-1');
            await dialog.getByRole('button', { name: 'Войти' }).click();
            await expect(toast(page)).toContainText('Слишком много');
            await both(`limit-${width}`);
            await page.unroute('**/api/auth/sign-in/email');
        }

        // Значок в шапке: гость, сессия читается, вошедший (`b47`, блок 7).
        // Снимок — ряд значков меню целиком: меню на главной ниже первого
        // экрана, кадр окна его не ловит.
        const icons = (trigger: Locator) => trigger.locator('xpath=..');
        const iconsShot = async (trigger: Locator, name: string) => {
            await trigger.scrollIntoViewIfNeeded();
            for (const theme of THEMES) {
                await setTheme(page, theme);
                await page.waitForTimeout(400);
                await icons(trigger).screenshot({
                    path: `${process.env.E2E_SHOTS}/trigger-${name}-${theme}.png`,
                });
            }
            await setTheme(page, 'light');
        };

        await setWidth(page, 1440);
        await page.goto('/ru');
        const guest = page.getByRole('button', { name: 'Профиль' }).first();
        await expect(guest).toBeEnabled();
        await iconsShot(guest, 'guest');

        await page.route('**/api/auth/get-session*', async route => {
            await new Promise(done => setTimeout(done, 8_000));
            // К этому времени страница могла уйти дальше — запрос отменён.
            await route.continue().catch(() => {});
        });
        await page.goto('/ru');
        const pending = page.getByRole('button', { name: 'Профиль' }).first();
        await expect(pending).toBeDisabled();
        await iconsShot(pending, 'pending');
        await page.unroute('**/api/auth/get-session*');

        const dialog = await openDialog(page);
        await fillLogin(dialog, existing.email, existing.password);
        expect((await submitToServer(page, dialog, 'login')).ok()).toBe(true);
        await expect(dialog).toBeHidden();
        await iconsShot(
            page.getByRole('link', { name: 'Профиль' }).first(),
            'signed-in'
        );

        // Вкладки «Фото / 360°» на странице вещи — в сиде у всех вещей 360°.
        const product = page.locator('a[href*="/product/"]').first();
        const href = await product.getAttribute('href');
        for (const width of STOREFRONT_WIDTHS) {
            await setWidth(page, width);
            await page.goto(href!);
            const tabs = page.getByRole('tablist');
            await tabs.scrollIntoViewIfNeeded();
            await both(`gallery-${width}`);
        }
    });
});
