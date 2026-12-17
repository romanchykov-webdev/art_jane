'use client';

import { Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';

/** Общее у форм входа и регистрации: почта и замок живут в окне. */
export interface AuthFormProps {
    /** Почта одна на обе вкладки — переключение её не стирает (сценарий 6). */
    email: string;
    onEmailChange: (email: string) => void;
    /** Сколько секунд кнопка ещё заперта после ответа 429; 0 — свободна. */
    lockSeconds: number;
    onLock: (seconds: number) => void;
    onSuccess: () => void;
}

interface AuthSubmitProps {
    mode: 'login' | 'register';
    isPending: boolean;
    lockSeconds: number;
}

/**
 * Главная кнопка окна (`b47`): в покое — «Войти» / «Зарегистрироваться»;
 * при отправке занята и говорит, чем («Входим…»); после ответа 429 заперта
 * и считает секунды — «Войти · 8 с», открывается сама.
 */
export function AuthSubmit({ mode, isPending, lockSeconds }: AuthSubmitProps) {
    const t = useTranslations('auth.submit');
    const label = t(mode);

    let content: React.ReactNode = label;
    if (isPending) {
        content = (
            <>
                <Loader2 className="animate-spin" aria-hidden="true" />
                {t(mode === 'login' ? 'loginPending' : 'registerPending')}
            </>
        );
    } else if (lockSeconds > 0) {
        content = t('wait', { label, seconds: lockSeconds });
    }

    return (
        <Button
            type="submit"
            size="cta"
            disabled={isPending || lockSeconds > 0}
        >
            {content}
        </Button>
    );
}
