'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';

import { signIn } from '@/lib/auth-client';
import { validateLogin, type FieldErrors } from '@/lib/validations/auth';

import { AuthField } from './auth-field';
import { AuthSubmit, type AuthFormProps } from './auth-submit';
import { useAuthRequest } from './use-auth-request';

type Field = 'email' | 'password';

const IDS: Record<Field, string> = {
    email: 'login-email',
    password: 'login-password',
};

/**
 * Вход по паролю (`b47`, «Вход · покой»). Проверка полей — на месте и без
 * запроса (сценарий 4); ответ сервера — тостом (`useAuthRequest`).
 * `noValidate` снимает браузерные пузыри на чужом языке: ошибки рисует
 * сама форма.
 *
 * «Забыли пароль?» с листа не ставится до К9 — восстановлению пароля
 * вести некуда (решение владельца по задаче 29).
 */
export function LoginForm({
    email,
    onEmailChange,
    lockSeconds,
    onLock,
    onSuccess,
}: AuthFormProps) {
    const t = useTranslations('auth');
    const [password, setPassword] = useState('');
    const [errors, setErrors] = useState<FieldErrors<Field>>({});
    const [isPending, setIsPending] = useState(false);
    const send = useAuthRequest(onLock);

    const clearError = (field: Field) =>
        setErrors(current => ({ ...current, [field]: undefined }));

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        const found = validateLogin({ email, password });
        setErrors(found);
        const firstInvalid = (['email', 'password'] as const).find(
            field => found[field]
        );
        if (firstInvalid) {
            document.getElementById(IDS[firstInvalid])?.focus();
            return;
        }

        setIsPending(true);
        const ok = await send(fetchOptions =>
            signIn.email({ email: email.trim(), password }, fetchOptions)
        );
        setIsPending(false);
        if (ok) {
            toast.success(t('toast.signedIn'));
            onSuccess();
        }
    };

    const errorText = (field: Field) => {
        const key = errors[field];
        return key ? t(`validation.${key}`) : undefined;
    };

    return (
        <form noValidate onSubmit={handleSubmit} className="grid gap-4">
            <div className="grid gap-3.5">
                <AuthField
                    id={IDS.email}
                    label={t('fields.email')}
                    type="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder={t('fields.emailPlaceholder')}
                    value={email}
                    onChange={event => {
                        onEmailChange(event.target.value);
                        clearError('email');
                    }}
                    disabled={isPending}
                    error={errorText('email')}
                />
                <AuthField
                    id={IDS.password}
                    label={t('fields.password')}
                    type="password"
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={event => {
                        setPassword(event.target.value);
                        clearError('password');
                    }}
                    disabled={isPending}
                    error={errorText('password')}
                />
            </div>
            <AuthSubmit
                mode="login"
                isPending={isPending}
                lockSeconds={lockSeconds}
            />
        </form>
    );
}
