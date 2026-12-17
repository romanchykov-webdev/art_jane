import { z } from 'zod';

/**
 * Проверки окна входа и регистрации, которые видны без сервера (задача 29,
 * сценарий 4): ошибка встаёт под поле, запрос не уходит. Решение владельца
 * 22 октября: тост — только ответу сервера.
 *
 * Правила повторяют сервер better-auth 1.6.2, чтобы проверка на месте не
 * пропускала то, что он отвергнет, и не отвергала то, что он примет:
 * адрес — `z.email()`, как в `sign-up.mjs` и `sign-in.mjs`; пароль — не
 * короче 8 (`minPasswordLength` по умолчанию в `create-context.mjs`,
 * проект его не меняет). На входе длина тоже проверяется: короче восьми
 * сервер пароль не принимал никогда, значит такой пароль заведомо неверен.
 *
 * Возвращаются ключи словаря `auth.validation`, а не тексты.
 */

export const MIN_PASSWORD_LENGTH = 8;

export type AuthFieldError =
    | 'nameRequired'
    | 'emailRequired'
    | 'emailInvalid'
    | 'passwordRequired'
    | 'passwordTooShort'
    | 'confirmRequired'
    | 'confirmMismatch';

export interface LoginValues {
    email: string;
    password: string;
}

export interface RegisterValues extends LoginValues {
    name: string;
    confirm: string;
}

export type FieldErrors<F extends string> = Partial<Record<F, AuthFieldError>>;

const emailSchema = z.email();

function checkEmail(email: string): AuthFieldError | undefined {
    const trimmed = email.trim();
    if (!trimmed) return 'emailRequired';
    if (!emailSchema.safeParse(trimmed).success) return 'emailInvalid';
    return undefined;
}

function checkPassword(password: string): AuthFieldError | undefined {
    if (!password) return 'passwordRequired';
    if (password.length < MIN_PASSWORD_LENGTH) return 'passwordTooShort';
    return undefined;
}

/** Убирает поля без ошибки: `{}` — значит, можно отправлять. */
function compact<F extends string>(
    errors: Record<F, AuthFieldError | undefined>
): FieldErrors<F> {
    const result: FieldErrors<F> = {};
    for (const field of Object.keys(errors) as F[]) {
        const error = errors[field];
        if (error) result[field] = error;
    }
    return result;
}

export function validateLogin(
    values: LoginValues
): FieldErrors<'email' | 'password'> {
    return compact({
        email: checkEmail(values.email),
        password: checkPassword(values.password),
    });
}

export function validateRegister(
    values: RegisterValues
): FieldErrors<'name' | 'email' | 'password' | 'confirm'> {
    let confirm: AuthFieldError | undefined;
    if (!values.confirm) confirm = 'confirmRequired';
    else if (values.confirm !== values.password) confirm = 'confirmMismatch';

    return compact({
        name: values.name.trim() ? undefined : 'nameRequired',
        email: checkEmail(values.email),
        password: checkPassword(values.password),
        confirm,
    });
}
