'use client';

import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import {
    describeAuthError,
    NETWORK_FAILURE,
    type AuthErrorInput,
    type AuthFailure,
} from '@/lib/auth-errors';

/** Ловит заголовки ответа: в объект ошибки better-auth они не попадают. */
interface FetchOptions {
    onError: (context: { response: Response }) => void;
}

type Send = (
    fetchOptions: FetchOptions
) => Promise<{ error: AuthErrorInput | null }>;

/** Один тост на окно: новая неудача заменяет прежнюю, а не копится. */
const TOAST_ID = 'auth';

/**
 * Отправка входа или регистрации и ответ сервера тостом (`b47`, «Ответы
 * сервера»). Возвращает `true`, если сервер принял.
 *
 * Тексты — по разбору кода (`describeAuthError`), не по английской строке
 * библиотеки. Обрыв сети better-fetch не ловит — его ловит `catch`.
 *
 * @param onLock — при ответе 429: на сколько секунд запереть кнопку
 *   (решение владельца по задаче 29: отсчёт держит кнопка, как на борде).
 */
export function useAuthRequest(onLock: (seconds: number) => void) {
    const t = useTranslations('auth.errors');

    function show(failure: AuthFailure) {
        const seconds = failure.retryAfter ?? 0;
        const options = {
            id: TOAST_ID,
            description: t(`${failure.kind}.text`, { seconds }),
        };
        const title = t(`${failure.kind}.title`);
        if (failure.tone === 'warning') toast.warning(title, options);
        else toast.error(title, options);
    }

    return async function send(request: Send): Promise<boolean> {
        let retryAfter: string | null = null;
        let failure: AuthFailure;
        try {
            const { error } = await request({
                onError: ({ response }) => {
                    retryAfter = response.headers.get('X-Retry-After');
                },
            });
            if (!error) {
                toast.dismiss(TOAST_ID);
                return true;
            }
            failure = describeAuthError(error, retryAfter);
        } catch {
            failure = NETWORK_FAILURE;
        }

        show(failure);
        if (failure.retryAfter) onLock(failure.retryAfter);
        return false;
    };
}
