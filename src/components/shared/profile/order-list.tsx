'use client';

import { useEffect, useState } from 'react';

import {
    OrderCard,
    type OrderCardData,
} from '@/components/shared/profile/order-card';

interface OrderListProps {
    orders: OrderCardData[];
    /** Время запроса с сервера — первый рендер совпадает на сервере и в браузере. */
    serverNow: number;
}

/** Как часто пересчитывать таймер: минуты на карточке — с запасом. */
const TICK_MS = 15_000;

/**
 * Сетка карточек вкладки «Заказы» (лист `b37`): две колонки с
 * `align-items: start` — короткая карточка рядом с длинной не тянется
 * пустотой, а кончается там, где кончилась.
 *
 * Время — одно на все карточки. Первый рендер — по часам сервера (иначе
 * минуты на сервере и в браузере разошлись бы при гидратации), дальше — по
 * часам браузера. Тикает, только пока есть заказ, ждущий оплаты: таймер
 * доходит до нуля, и карточка сама становится «Бронь истекла».
 */
export function OrderList({ orders, serverNow }: OrderListProps) {
    const [now, setNow] = useState(serverNow);
    const hasPending = orders.some(order => order.status === 'PENDING');

    useEffect(() => {
        if (!hasPending) return;
        const tick = () => setNow(Date.now());
        tick();
        const id = setInterval(tick, TICK_MS);
        return () => clearInterval(id);
    }, [hasPending]);

    const at = new Date(now);

    return (
        <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-2">
            {orders.map(order => (
                <OrderCard key={order.id} order={order} now={at} />
            ))}
        </div>
    );
}
