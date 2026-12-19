'use client';

import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { MapPin } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import Image from 'next/image';
import { memo } from 'react';

import { buttonVariants } from '@/components/ui/button';
import type { OrderStatus } from '@/generated/prisma';
import { Link } from '@/i18n/navigation';
import { ORDER_TIME_ZONE } from '@/lib/order-number';
import { orderStatusView, type OrderStatusView } from '@/lib/order-status';
import { cn } from '@/lib/utils';

export interface OrderCardData {
    id: string;
    number: string;
    status: OrderStatus;
    createdAt: Date;
    updatedAt: Date;
    totalAmount: number;
    customerName: string | null;
    customerPhone: string | null;
    shippingStreet: string | null;
    shippingPostalCode: string | null;
    shippingCity: string | null;
    shippingState: string | null;
    shippingCountry: string | null;
    items: {
        id: string;
        priceAtOrder: number;
        titleAtOrder: string;
        product: { slug: string; thumbnailFront: string };
    }[];
}

interface OrderCardProps {
    order: OrderCardData;
    /** Текущее время — от списка: таймер у всех карточек один. */
    now: Date;
}

type Kind = OrderStatusView['kind'];

/**
 * Статус — цвет и форма разом: у каждого своя иконка, поэтому он читается и
 * при дальтонизме. Синего в палитре нет: «Готовим к отправке» — зелёный
 * контуром, «Отправлен» — тот же зелёный заливкой (`b37`, `.or-st`).
 */
const STATUS_CLASS: Record<Kind, string> = {
    awaiting: 'border-acc/36 bg-acc/14 text-acc-text',
    preparing: 'border-ok/34 bg-ok/13 text-ok',
    shipped: 'border-ok bg-ok text-sub-base',
    cancelled: 'border-danger-line bg-danger-soft text-danger',
    expired: 'border-danger-line bg-danger-soft text-danger',
};

/** Иконки статусов — с листа `b37`, штрих в цвет плашки. */
const STATUS_ICON: Record<Kind, React.ReactNode> = {
    awaiting: (
        <>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
        </>
    ),
    preparing: (
        <>
            <path d="M3 8l9-5 9 5v8l-9 5-9-5z" />
            <path d="M3 8l9 5 9-5" />
            <path d="M12 13v8" />
        </>
    ),
    shipped: (
        <>
            <path d="M3 6.5h10.5v9H3z" />
            <path d="M13.5 9.5h3.8l3.2 3.2v2.8h-7z" />
            <circle cx="7" cy="18" r="1.6" />
            <circle cx="17.5" cy="18" r="1.6" />
        </>
    ),
    cancelled: (
        <>
            <circle cx="12" cy="12" r="9" />
            <path d="M9 9l6 6M15 9l-6 6" />
        </>
    ),
    expired: (
        <>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l2.5 1.5" />
            <path d="M4.5 4.5 19.5 19.5" />
        </>
    ),
};

function StatusIcon({ kind, size }: { kind: Kind; size: number }) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={size > 16 ? 1.8 : 2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="flex-none"
        >
            {STATUS_ICON[kind]}
        </svg>
    );
}

/** Телефон снимка — в E.164 (`+393201234567`); людям — с пробелами. */
function formatPhone(phone: string): string {
    return parsePhoneNumberFromString(phone)?.formatInternational() ?? phone;
}

/**
 * Карточка заказа в профиле (лист `b37`). Сама карточка — ниша на подложке,
 * как всё в профиле; плашка с названием поверх фотографии — стекло на
 * токенах (в светлой теме светлая, в тёмной тёмная), а не вечное
 * `bg-black/40`.
 *
 * Номер и дата — из базы, дата по Риму, как и в номере: «29 сентября 2026»,
 * без «г.». Доставка — снимок в `Order`: куда поехал этот заказ, а не куда
 * поедет следующий. Итог — `totalAmount`, то, что заплачено, а не сумма
 * позиций (решение 8 октября).
 *
 * Блок отправления, «Деньги возвращены» и «Отказаться от покупки» — К7.
 */
function OrderCardBase({ order, now }: OrderCardProps) {
    const t = useTranslations('profile.orders');
    const format = useFormatter();
    const view = orderStatusView(order, now);
    const isOff = view.kind === 'cancelled' || view.kind === 'expired';

    const euro = (cents: number) =>
        format.number(cents / 100, {
            style: 'currency',
            currency: 'EUR',
            minimumFractionDigits: 0,
            maximumFractionDigits: 2,
        });

    // День с месяцем и год — порознь: целиком русская дата получает хвост
    // «г.», который на борде убран. Порядок частей — в словаре.
    const date = t('date', {
        dayMonth: format.dateTime(order.createdAt, {
            day: 'numeric',
            month: 'long',
            timeZone: ORDER_TIME_ZONE,
        }),
        year: format.dateTime(order.createdAt, {
            year: 'numeric',
            timeZone: ORDER_TIME_ZONE,
        }),
    });

    const phone = order.customerPhone && formatPhone(order.customerPhone);
    const place = [
        [order.shippingPostalCode, order.shippingCity]
            .filter(Boolean)
            .join(' '),
        order.shippingState,
    ]
        .filter(Boolean)
        .join(', ');
    const placeLine = [place, order.shippingCountry]
        .filter(Boolean)
        .join(' · ');
    const hasRecipient = Boolean(order.customerName || phone);
    const hasAddress =
        hasRecipient || Boolean(order.shippingStreet || placeLine);

    return (
        <article
            data-testid="order-card"
            className="niche flex flex-col gap-5 rounded-3xl p-6"
        >
            <header className="flex items-start justify-between gap-4 border-b border-well-line pb-4 max-lg:flex-col max-lg:gap-2.5">
                <div>
                    <h2 className="num font-jane text-[17px] tracking-[0.08em] whitespace-nowrap text-t-1">
                        {order.number}
                    </h2>
                    <p className="mt-1.25 text-[13px] text-t-3">{date}</p>
                </div>
                <span
                    data-testid="order-status"
                    className={cn(
                        'inline-flex h-7 flex-none items-center gap-1.75 rounded-pill border px-3.25 text-[11.5px] font-semibold tracking-[0.06em] whitespace-nowrap uppercase',
                        STATUS_CLASS[view.kind]
                    )}
                >
                    <StatusIcon kind={view.kind} size={13} />
                    {t(`status.${view.kind}`)}
                </span>
            </header>

            {view.kind === 'awaiting' && (
                // Полоса ожидания — не ниша: карточка сама уже ниша, а ниши
                // в нише не бывает. Плотный акцентный блок. В ряд с кнопкой
                // помещается только в широкой колонке (от 1200), ниже
                // складывается — иначе предупреждение рвётся на три строки.
                <div className="flex flex-col items-stretch gap-3.5 rounded-xl border border-acc/32 bg-acc/12 px-4 py-3.5 min-[1200px]:flex-row min-[1200px]:items-center min-[1200px]:justify-between min-[1200px]:gap-4">
                    <div className="flex min-w-0 flex-1 items-center gap-2.75">
                        <span className="text-acc-text">
                            <StatusIcon kind="awaiting" size={22} />
                        </span>
                        <div className="min-w-0">
                            <p className="text-[13.5px] font-semibold text-t-1">
                                {t.rich('holdLeft', {
                                    minutes: view.minutesLeft,
                                    num: chunks => (
                                        <span className="num">{chunks}</span>
                                    ),
                                })}
                            </p>
                            <p className="mt-0.75 text-xs leading-normal text-t-2">
                                {t('holdNote', { count: order.items.length })}
                            </p>
                        </div>
                    </div>
                    <Link
                        href="/checkout"
                        className={cn(
                            buttonVariants(),
                            'font-jane max-[1199px]:w-full'
                        )}
                    >
                        {t('pay')}
                    </Link>
                </div>
            )}

            <ul className="flex flex-col gap-4">
                {order.items.map(item => (
                    <li key={item.id}>
                        <Link
                            href={`/product/${item.product.slug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group/item relative block aspect-4/5 overflow-hidden rounded-2xl bg-well"
                        >
                            <Image
                                src={item.product.thumbnailFront}
                                alt=""
                                fill
                                sizes="(max-width: 768px) 100vw, 480px"
                                className={cn(
                                    'object-cover transition-transform duration-700 group-hover/item:scale-105',
                                    // Несостоявшийся заказ гаснет.
                                    isOff && 'opacity-72 grayscale-80'
                                )}
                            />
                            <span className="glass absolute inset-x-0 bottom-0 flex items-end justify-between gap-3.5 rounded-none border-x-0 border-b-0 px-4.5 py-4">
                                <span className="font-jane text-[17px] leading-tight tracking-[0.03em] text-t-1 md:text-[19px]">
                                    {item.titleAtOrder}
                                </span>
                                <span className="num text-base font-bold whitespace-nowrap text-t-1">
                                    {euro(item.priceAtOrder)}
                                </span>
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>

            {hasAddress && (
                <div className="flex flex-col gap-2 border-t border-well-line pt-4 text-[13.5px] leading-[1.55] text-t-2">
                    <span className="text-[11.5px] tracking-widest text-t-3 uppercase">
                        {t('delivery')}
                    </span>
                    {hasRecipient && (
                        <p className="flex items-center gap-2.25">
                            <MapPin
                                className="size-3.5 flex-none text-t-3"
                                strokeWidth={1.9}
                                aria-hidden="true"
                            />
                            <span>
                                {order.customerName && (
                                    <b className="font-semibold text-t-1">
                                        {order.customerName}
                                    </b>
                                )}
                                {order.customerName && phone && ' · '}
                                {phone}
                            </span>
                        </p>
                    )}
                    {(order.shippingStreet || placeLine) && (
                        <p>
                            {order.shippingStreet}
                            {order.shippingStreet && placeLine && <br />}
                            {placeLine}
                        </p>
                    )}
                </div>
            )}

            <div className="flex items-center justify-between border-t border-well-line pt-4">
                <span className="text-xs tracking-widest text-t-3 uppercase">
                    {t('total')}
                </span>
                <span
                    data-testid="order-total"
                    className="num text-2xl font-bold text-t-1"
                >
                    {euro(order.totalAmount)}
                </span>
            </div>
        </article>
    );
}

export const OrderCard = memo(OrderCardBase);
