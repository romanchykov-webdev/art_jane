import { expect, test as setup } from '@playwright/test';
import { randomBytes, randomUUID } from 'node:crypto';

import { deleteTestUsers } from './buyer-db';
import { BUYER_NAME, BUYER_STATE, newBuyerEmail } from './buyer-user';

/**
 * Регистрация тестового покупателя перед прогоном проекта `buyer`.
 *
 * Тот же вход по паролю, что у людей: `/api/auth/sign-up/email`.
 * Подтверждения почты в проекте нет, а `autoSignIn` в `src/lib/auth.ts`
 * сразу ставит куку сессии — её и сохраняет `storageState`. Запрос идёт
 * через `page.request`: у него общие куки с браузерным контекстом.
 *
 * Пользователь — только покупатель. Когда в К7 появится роль, здесь
 * проверить, что роль — покупатель, а не владелец.
 */
setup('регистрация тестового покупателя', async ({ page, baseURL }) => {
    await deleteTestUsers();

    const response = await page.request.post('/api/auth/sign-up/email', {
        data: {
            email: newBuyerEmail(randomUUID()),
            password: randomBytes(24).toString('base64url'),
            name: BUYER_NAME,
        },
        // better-auth сверяет источник запроса с доверенными адресами.
        headers: { origin: baseURL! },
    });
    expect(response.ok(), await response.text()).toBe(true);

    // Сессия работает: профиль открывается, а не уводит гостя на главную.
    await page.goto('/ru/profile');
    await expect(page).toHaveURL('/ru/profile');

    await page.context().storageState({ path: BUYER_STATE });
});
