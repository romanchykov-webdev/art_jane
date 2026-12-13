/**
 * Тестовый покупатель для проекта `buyer` (задача 24).
 *
 * Заводится на один прогон: setup регистрирует его со случайной почтой и
 * случайным паролем, teardown удаляет. Постоянного пароля в репозитории
 * нет нарочно: база пока одна с живым сайтом, и пароль в публичном коде
 * открыл бы вход туда.
 *
 * Почта — `e2e-<случайное>@example.test`: домен `.test` зарезервирован,
 * настоящим не бывает. Удаление идёт только по этому шаблону — больше
 * тесты в базе ничего не трогают.
 */

/** Состояние входа: каталог `playwright/.auth/` — в `.gitignore`. */
export const BUYER_STATE = 'playwright/.auth/buyer.json';

/** Имя на плашке профиля — по нему спек профиля узнаёт пользователя. */
export const BUYER_NAME = 'E2E Buyer';

export const EMAIL_PREFIX = 'e2e-';
export const EMAIL_DOMAIN = '@example.test';

export function newBuyerEmail(id: string): string {
    return `${EMAIL_PREFIX}${id}${EMAIL_DOMAIN}`;
}
