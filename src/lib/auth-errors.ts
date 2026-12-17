/**
 * Разбор отказа входа и регистрации (задача 29, лист `b47`, «Ответы
 * сервера»).
 *
 * `signIn.email` и `signUp.email` возвращают ошибку **обычным объектом**
 * `{ code, message, status, statusText }` — его собирает спредом
 * `@better-fetch/fetch`, поэтому прежняя проверка `instanceof Error` была
 * ложна всегда, и человек читал запасной текст. Здесь решение принимается
 * по коду и статусу, а текст — по словарю (`auth.errors.<kind>`), не по
 * английской строке библиотеки.
 *
 * Коды проверены по установленной better-auth 1.6.2:
 * - вход: все четыре ветки отказа в `sign-in.mjs` отдают один код
 *   `INVALID_EMAIL_OR_PASSWORD` — неизвестный адрес, учётная запись без
 *   пароля (вход через Google) и неверный пароль не различимы, и это
 *   правильно: иначе перебором собирался бы список адресов;
 * - регистрация: `USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL` (422),
 *   `PASSWORD_TOO_SHORT`, `PASSWORD_TOO_LONG`, `INVALID_EMAIL`;
 * - лимит: три запроса за 10 секунд на `/sign-in` и `/sign-up`, ответ 429
 *   **без кода**, секунды — в заголовке `X-Retry-After`.
 */

export type AuthErrorKind =
    | 'invalidCredentials'
    | 'emailTaken'
    | 'tooManyRequests'
    | 'passwordTooShort'
    | 'passwordTooLong'
    | 'invalidEmail'
    | 'network'
    | 'unknown';

export interface AuthFailure {
    kind: AuthErrorKind;
    /** Цвет тоста: красный — ошибка, янтарный — «подождите / войдите». */
    tone: 'error' | 'warning';
    /** Только у `tooManyRequests`: сколько секунд ждать. */
    retryAfter?: number;
}

/** Ошибка, как её отдаёт клиент better-auth. */
export interface AuthErrorInput {
    code?: string | undefined;
    message?: string | undefined;
    status?: number | undefined;
}

/** Обрыв сети или сервер упал — «Сервер не ответил». */
export const NETWORK_FAILURE: AuthFailure = { kind: 'network', tone: 'error' };

/**
 * Окно лимита better-auth на вход и регистрацию — `window: 10` в
 * `getDefaultSpecialRules`. Если заголовка почему-то нет, ждать всё окно.
 */
const RATE_LIMIT_WINDOW_SECONDS = 10;

const BY_CODE: Record<string, AuthFailure> = {
    INVALID_EMAIL_OR_PASSWORD: { kind: 'invalidCredentials', tone: 'error' },
    USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: {
        kind: 'emailTaken',
        tone: 'warning',
    },
    PASSWORD_TOO_SHORT: { kind: 'passwordTooShort', tone: 'error' },
    PASSWORD_TOO_LONG: { kind: 'passwordTooLong', tone: 'error' },
    INVALID_EMAIL: { kind: 'invalidEmail', tone: 'error' },
};

function parseRetryAfter(header: string | null | undefined): number {
    const seconds = Number.parseInt(header ?? '', 10);
    if (Number.isNaN(seconds)) return RATE_LIMIT_WINDOW_SECONDS;
    return Math.max(1, seconds);
}

/**
 * @param error — `error` из ответа `signIn.email` / `signUp.email`.
 * @param retryAfter — заголовок `X-Retry-After` того же ответа: в объект
 *   ошибки заголовки не попадают, их достаёт `onError` в `fetchOptions`.
 */
export function describeAuthError(
    error: AuthErrorInput,
    retryAfter?: string | null
): AuthFailure {
    if (error.status === 429) {
        return {
            kind: 'tooManyRequests',
            tone: 'warning',
            retryAfter: parseRetryAfter(retryAfter),
        };
    }

    const known = error.code ? BY_CODE[error.code] : undefined;
    if (known) return known;

    if (error.status !== undefined && error.status >= 500) {
        return NETWORK_FAILURE;
    }

    return { kind: 'unknown', tone: 'error' };
}
