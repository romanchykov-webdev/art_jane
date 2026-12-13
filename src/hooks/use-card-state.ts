'use client';

import { useCallback, useSyncExternalStore } from 'react';

import type { ProductStatus } from '@/generated/prisma';
import { type CardState, getCardState } from '@/lib/product-card-state';

/**
 * Состояние карточки по часам браузера (задача 25, сценарии 3 и 4).
 *
 * На сервере и при гидратации — без времени брони: сервер живёт в UTC.
 * В браузере живая бронь получает время, а в миг окончания карточка сама
 * перерисовывается в «Забронирована» без времени — прошедшее время не
 * показывается, даже если страница открыта давно.
 *
 * `useSyncExternalStore`, а не эффект с `setState`: снимок — признак
 * «бронь ещё жива», он не меняется между вызовами, а подписка — таймер
 * до окончания брони.
 */
export function useCardState(
    status: ProductStatus,
    reservedUntil: Date | null
): CardState {
    const until = reservedUntil?.getTime() ?? null;

    const subscribe = useCallback(
        (onChange: () => void) => {
            if (until === null) return () => {};
            const ms = until - Date.now();
            if (ms <= 0) return () => {};
            const id = setTimeout(onChange, ms + 50);
            return () => clearTimeout(id);
        },
        [until]
    );

    const live = useSyncExternalStore(
        subscribe,
        () => {
            const state = getCardState(status, reservedUntil, new Date());
            return state.kind === 'reserved' && state.until !== null;
        },
        () => false
    );

    return live && reservedUntil
        ? { kind: 'reserved', until: reservedUntil }
        : getCardState(status, reservedUntil, null);
}
