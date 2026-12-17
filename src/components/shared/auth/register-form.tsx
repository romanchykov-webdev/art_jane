'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';

import { signUp } from '@/lib/auth-client';
import { validateRegister, type FieldErrors } from '@/lib/validations/auth';

import { AuthField } from './auth-field';
import { AuthSubmit, type AuthFormProps } from './auth-submit';
import { useAuthRequest } from './use-auth-request';

type Field = 'name' | 'email' | 'password' | 'confirm';

const ORDER: readonly Field[] = ['name', 'email', 'password', 'confirm'];

const IDS: Record<Field, string> = {
    name: 'register-name',
    email: 'register-email',
    password: 'register-password',
    confirm: 'register-confirm',
};

/**
 * Регистрация (`b47`, «Регистрация · четыре поля»). Повтор пароля оставлен
 * решением владельца 22 октября; «Пароли не совпадают» — под ним, а не
 * тостом (решение 24 октября). Почта не подтверждается: `autoSignIn` в
 * `src/lib/auth.ts` впускает сразу, экрана «проверьте почту» нет.
 *
 * Подсказка «Как вас называть» видна, пока поле пустое: на борде у
 * заполненного поля её нет — объяснение нужно до ввода, а не после.
 */
export function RegisterForm({
    email,
    onEmailChange,
    lockSeconds,
    onLock,
    onSuccess,
}: AuthFormProps) {
    const t = useTranslations('auth');
    const [name, setName] = useState('');
    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [errors, setErrors] = useState<FieldErrors<Field>>({});
    const [isPending, setIsPending] = useState(false);
    const send = useAuthRequest(onLock);

    const clearError = (field: Field) =>
        setErrors(current => ({ ...current, [field]: undefined }));

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        const found = validateRegister({ name, email, password, confirm });
        setErrors(found);
        const firstInvalid = ORDER.find(field => found[field]);
        if (firstInvalid) {
            document.getElementById(IDS[firstInvalid])?.focus();
            return;
        }

        setIsPending(true);
        const ok = await send(fetchOptions =>
            signUp.email(
                { name: name.trim(), email: email.trim(), password },
                fetchOptions
            )
        );
        setIsPending(false);
        if (ok) {
            toast.success(t('toast.signedUp'));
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
                    id={IDS.name}
                    label={t('fields.name')}
                    autoComplete="nickname"
                    placeholder={t('fields.namePlaceholder')}
                    value={name}
                    onChange={event => {
                        setName(event.target.value);
                        clearError('name');
                    }}
                    disabled={isPending}
                    hint={name ? undefined : t('fields.nameHint')}
                    error={errorText('name')}
                />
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
                    autoComplete="new-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={event => {
                        setPassword(event.target.value);
                        clearError('password');
                    }}
                    disabled={isPending}
                    hint={t('fields.passwordHint')}
                    error={errorText('password')}
                />
                <AuthField
                    id={IDS.confirm}
                    label={t('fields.confirm')}
                    type="password"
                    autoComplete="new-password"
                    placeholder="••••••••"
                    value={confirm}
                    onChange={event => {
                        setConfirm(event.target.value);
                        clearError('confirm');
                    }}
                    disabled={isPending}
                    error={errorText('confirm')}
                />
            </div>
            <AuthSubmit
                mode="register"
                isPending={isPending}
                lockSeconds={lockSeconds}
            />
        </form>
    );
}
