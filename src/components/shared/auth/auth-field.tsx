'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface AuthFieldProps
    extends Omit<React.ComponentProps<'input'>, 'id' | 'aria-invalid'> {
    id: string;
    label: string;
    /** Подсказка под полем, пока ошибки нет (`.au-hint` на `b47`). */
    hint?: string | undefined;
    /** Ошибка под полем: красная кромка и строка `.ds-hint`. */
    error?: string | undefined;
}

/**
 * Поле окна входа (`b47`): подпись, ниша, под ней подсказка или ошибка.
 *
 * Ошибка встаёт **на место** подсказки, а не рядом: две строки под полем
 * говорили бы одно и то же («не короче восьми» и «короче восьми»). Связь
 * с полем — `aria-describedby`, красная кромка — `aria-invalid`
 * (`.ds-input[aria-invalid='true']`).
 *
 * Поле пароля получает глаз внутри ниши справа — `.au-eye` на борде.
 */
export function AuthField({
    id,
    label,
    hint,
    error,
    type,
    className,
    disabled,
    ...input
}: AuthFieldProps) {
    const t = useTranslations('auth.fields');
    const isPassword = type === 'password';
    const [isShown, setIsShown] = useState(false);

    const hintId = `${id}-hint`;
    const errorId = `${id}-error`;
    const describedBy = error ? errorId : hint ? hintId : undefined;

    return (
        <div className="ds-field">
            <label htmlFor={id} className="ds-label">
                {label}
            </label>
            <div className="relative">
                <Input
                    id={id}
                    type={isPassword && isShown ? 'text' : type}
                    disabled={disabled}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={describedBy}
                    className={cn(isPassword && 'pr-11', className)}
                    {...input}
                />
                {isPassword && (
                    <button
                        type="button"
                        onClick={() => setIsShown(shown => !shown)}
                        disabled={disabled}
                        aria-label={
                            isShown ? t('hidePassword') : t('showPassword')
                        }
                        aria-controls={id}
                        className="absolute right-2 top-1/2 inline-flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-t-3 outline-none transition-colors hover:text-t-1 focus-visible:shadow-(--focus-ring) disabled:cursor-not-allowed"
                    >
                        {isShown ? (
                            <EyeOff className="size-4" aria-hidden="true" />
                        ) : (
                            <Eye className="size-4" aria-hidden="true" />
                        )}
                    </button>
                )}
            </div>
            {error ? (
                <p id={errorId} className="ds-hint">
                    {error}
                </p>
            ) : hint ? (
                <p
                    id={hintId}
                    className="text-[12.5px] leading-normal text-t-3"
                >
                    {hint}
                </p>
            ) : null}
        </div>
    );
}
