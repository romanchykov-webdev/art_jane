import { describe, expect, it } from 'vitest';

import { describeAuthError, NETWORK_FAILURE } from '@/lib/auth-errors';

/**
 * Ответы сервера на вход и регистрацию (задача 29, «Сценарии» 1–3).
 *
 * Ошибка приходит от `signIn.email` / `signUp.email` обычным объектом
 * `{ code, message, status, statusText }` — не `Error`. Коды проверены по
 * установленной better-auth 1.6.2 (`sign-in.mjs`, `sign-up.mjs`,
 * `rate-limiter/index.mjs`), а не по документации.
 */
describe('describeAuthError', () => {
    describe('сценарий 1: неверный пароль и неизвестный адрес — одна ошибка', () => {
        it('INVALID_EMAIL_OR_PASSWORD — «неверная почта или пароль»', () => {
            expect(
                describeAuthError({
                    code: 'INVALID_EMAIL_OR_PASSWORD',
                    message: 'Invalid email or password',
                    status: 401,
                })
            ).toEqual({ kind: 'invalidCredentials', tone: 'error' });
        });

        it('неизвестный адрес отдаёт тот же код — и тот же ответ', () => {
            // Все четыре ветки отказа в `sign-in.mjs` (нет пользователя, нет
            // записи с паролем, нет хеша, пароль не тот) бросают один код.
            const unknownEmail = describeAuthError({
                code: 'INVALID_EMAIL_OR_PASSWORD',
                status: 401,
            });
            const wrongPassword = describeAuthError({
                code: 'INVALID_EMAIL_OR_PASSWORD',
                status: 401,
            });
            expect(unknownEmail).toEqual(wrongPassword);
        });
    });

    describe('сценарий 2: адрес уже занят', () => {
        it('USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL — «этот адрес уже занят», а не «ошибка регистрации»', () => {
            expect(
                describeAuthError({
                    code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL',
                    message: 'User already exists. Use another email.',
                    status: 422,
                })
            ).toEqual({ kind: 'emailTaken', tone: 'warning' });
        });
    });

    describe('сценарий 3: четвёртая попытка за 10 секунд (429)', () => {
        // Ответ лимита — без кода: только `message` и статус.
        const tooMany = {
            message: 'Too many requests. Please try again later.',
            status: 429,
        };

        it('секунды берутся из X-Retry-After', () => {
            expect(describeAuthError(tooMany, '8')).toEqual({
                kind: 'tooManyRequests',
                tone: 'warning',
                retryAfter: 8,
            });
        });

        it('не превращается в «неверный пароль»', () => {
            expect(describeAuthError(tooMany, '3').kind).not.toBe(
                'invalidCredentials'
            );
        });

        it('без заголовка — ждать всё окно лимита, 10 секунд', () => {
            expect(describeAuthError(tooMany, null).retryAfter).toBe(10);
            expect(describeAuthError(tooMany, 'abc').retryAfter).toBe(10);
        });

        it('ноль и меньше — всё равно хотя бы секунда', () => {
            // `getRetryAfter` округляет вверх, но на границе окна может
            // прийти 0 — кнопка не должна мигнуть запертой на 0 с.
            expect(describeAuthError(tooMany, '0').retryAfter).toBe(1);
        });
    });

    describe('прочие ответы', () => {
        it('слишком короткий пароль и неверный адрес — свои тексты', () => {
            expect(
                describeAuthError({ code: 'PASSWORD_TOO_SHORT', status: 400 })
                    .kind
            ).toBe('passwordTooShort');
            expect(
                describeAuthError({ code: 'PASSWORD_TOO_LONG', status: 400 })
                    .kind
            ).toBe('passwordTooLong');
            expect(
                describeAuthError({ code: 'INVALID_EMAIL', status: 400 }).kind
            ).toBe('invalidEmail');
        });

        it('ошибка сервера — «сервер не ответил»', () => {
            expect(describeAuthError({ status: 502 })).toEqual(NETWORK_FAILURE);
        });

        it('незнакомый код — общий текст, не английская строка библиотеки', () => {
            expect(
                describeAuthError({
                    code: 'SOMETHING_NEW',
                    message: 'Something new',
                    status: 400,
                })
            ).toEqual({ kind: 'unknown', tone: 'error' });
        });

        it('обрыв сети — отдельный вид', () => {
            expect(NETWORK_FAILURE).toEqual({ kind: 'network', tone: 'error' });
        });
    });
});
