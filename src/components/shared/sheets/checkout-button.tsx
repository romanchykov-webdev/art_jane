'use client';

import { Loader2 } from 'lucide-react';
import { useLinkStatus } from 'next/link';

/**
 * Надпись ссылки «Перейти к оплате» в шторке корзины (задача 27). Пока
 * страница оформления грузится — крутилка на месте надписи: высота кнопки
 * та же. `useLinkStatus` работает только внутри `Link`.
 */
export function CheckoutLinkLabel({ label }: { label: string }) {
    const { pending } = useLinkStatus();

    return pending ? (
        <>
            <Loader2 className="size-6 animate-spin" aria-hidden="true" />
            <span className="sr-only">{label}</span>
        </>
    ) : (
        label
    );
}
