'use client';

import { Button } from '@/components/ui/button';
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

/** Прежняя кнопка — ею пользуется профиль, он переделывается в К5. */
export function CheckoutButton() {
    const { pending } = useLinkStatus();

    return (
        <Button
            disabled={pending}
            className="w-full bg-white text-black hover:bg-white/90 rounded-full font-jane
            transition-all duration-300
            h-14 text-xl tracking-wider disabled:opacity-100 cursor-pointer
            hover:shadow-even-md hover:text-amber-500
            "
        >
            {pending ? (
                <Loader2 className="w-6 h-6 animate-spin" />
            ) : (
                'CHECKOUT'
            )}
        </Button>
    );
}
