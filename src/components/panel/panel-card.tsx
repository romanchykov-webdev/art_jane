'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Clock3 } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import {
    CardPhoto,
    type Side,
} from '@/components/shared/shop/product-card/card-photo';
import { Link } from '@/i18n/navigation';
import { addedLabel, releaseParts } from '@/lib/panel-date';
import type { PanelItem, PanelItemState } from '@/lib/panel-items';
import { isReleased } from '@/lib/released';
import { cn } from '@/lib/utils';

import { CalendarIcon, CartIcon, HeartIcon, SpinIcon } from './panel-icons';

interface Props {
    item: PanelItem;
    state: PanelItemState;
    categoryName: string;
    /** Совпавший с поиском отрезок названия — подсвечивается. */
    highlight: [number, number] | null;
    /** Время запроса — у вещей прошлых лет дата добавления с годом. */
    now: Date;
}

/**
 * Карточка вещи в панели (лист `b40`): корпус, фото, подиум, стрелки,
 * бейдж и цена — витринные, теми же классами; меняется только подвал.
 * Вместо корзины и сердца — четыре ниши: избранное, корзины, съёмка 360°,
 * дата добавления. Ноль — тоже ответ: ниша на месте, гаснет число.
 *
 * Фото и название ведут на правку вещи (задача 35); при наведении
 * карточка приподнимается на 2 px с тенью, как на `b40`. Стрелки — соседи
 * ссылки, а не её дети: листают сторону, а не открывают форму.
 */
export function PanelCard({
    item,
    state,
    categoryName,
    highlight,
    now,
}: Props) {
    const t = useTranslations('panel.items.card');
    const format = useFormatter();
    const locale = useLocale();
    const [side, setSide] = useState<Side>('front');

    const badge =
        state === 'sold'
            ? { text: t('sold'), tone: 'sold' as const }
            : state === 'reserved'
              ? { text: t('reserved'), tone: 'hold' as const }
              : state === 'stale'
                ? { text: t('stale'), tone: 'stale' as const }
                : null;

    // «22 дек» по Риму; год — у вещей не этого года (`panel-date.ts`).
    const added = addedLabel(item.createdAt, now, locale);
    const editHref = `/panel/items/${item.id}`;
    // Отложенная (задача 36): справа на фото плашка с датой выхода по Риму.
    // Доступность и публикация независимы — бейдж статуса стоит слева.
    const release = isReleased(item, now)
        ? null
        : releaseParts(item.publishedAt, now, locale);

    return (
        <article className="flex h-full w-full flex-col overflow-hidden rounded-2xl shadow-[var(--g-shade)] transition-[translate,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_14px_38px_-12px_rgba(69,42,8,0.3)] motion-reduce:transition-none motion-reduce:hover:translate-y-0">
            <CardPhoto
                href={editHref}
                title={item.title}
                front={item.thumbnailFront}
                back={item.thumbnailBack}
                side={side}
                onFlip={() => setSide(s => (s === 'front' ? 'back' : 'front'))}
                gone={state !== 'available'}
                badge={badge}
                priority={false}
                arrows="always"
                corner={
                    release && (
                        <span
                            data-testid="card-release"
                            title={t('releaseTitle', release)}
                            className={PLATE}
                        >
                            <Clock3
                                aria-hidden="true"
                                className="size-3.25"
                                strokeWidth={1.9}
                            />
                            <span className="sr-only">
                                {t('releaseTitle', release)}
                            </span>
                            <span aria-hidden="true">
                                {t('release', release)}
                            </span>
                        </span>
                    )
                }
            />

            <div className="glass relative z-10 -mt-7 flex grow flex-col gap-3.5 rounded-t-xl rounded-b-none border-b-0 px-4 pt-4 pb-3.5">
                <div className="flex items-end justify-between gap-3 max-sm:flex-col max-sm:items-start max-sm:gap-2">
                    <div className="min-w-0">
                        <span className="mb-1.25 block text-[10.5px] tracking-[0.16em] text-t-3 uppercase">
                            {categoryName}
                        </span>
                        <h3 className="font-jane text-[15px] leading-[1.3] tracking-[0.02em] text-t-1">
                            <Link
                                href={editHref}
                                className="rounded-xs outline-none hover:text-acc-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acc"
                            >
                                <Highlighted
                                    text={item.title}
                                    range={highlight}
                                />
                            </Link>
                        </h3>
                        <p className="mt-1.5 text-xs text-t-3">
                            {t('size', { size: item.size })}
                        </p>
                    </div>
                    <span className="num text-[19px] leading-[normal] font-bold whitespace-nowrap text-t-1 max-sm:self-end">
                        {format.number(item.price / 100, {
                            style: 'currency',
                            currency: 'EUR',
                            minimumFractionDigits: 0,
                            maximumFractionDigits: 2,
                        })}
                    </span>
                </div>

                <div className="mt-auto flex flex-wrap gap-1.5">
                    <Chip
                        title={t('favorites')}
                        icon={<HeartIcon filled={item.favorites > 0} />}
                        value={item.favorites}
                    />
                    <Chip
                        title={t('carts')}
                        icon={<CartIcon />}
                        value={item.carts}
                    />
                    <span
                        title={item.has360 ? t('has360') : t('no360')}
                        className={cn(
                            chip,
                            item.has360
                                ? 'border-acc/30 bg-acc/11 text-acc-text shadow-none'
                                : 'text-t-3'
                        )}
                    >
                        <SpinIcon off={!item.has360} className="flex-none" />
                        360°
                    </span>
                    <span title={t('added')} className={chip}>
                        <CalendarIcon className="flex-none" />
                        <b className="num font-semibold text-t-1">{added}</b>
                    </span>
                </div>
            </div>
        </article>
    );
}

/**
 * Плашка даты выхода (`.ad-pub`, `b40`): плотная, не стеклянная — на
 * карточке уже три стекла, а цифры поверх размытого снимка читаются хуже
 * всего. Тёмная подложка цвета текста, светлые цифры.
 */
const PLATE =
    'absolute top-2.5 right-2.5 z-12 inline-flex h-6.75 items-center gap-1.5 rounded-pill bg-[color-mix(in_srgb,var(--t-1)_84%,transparent)] px-2.75 text-[11.5px] font-semibold tracking-[0.02em] text-sub-base tabular-nums shadow-[0_2px_8px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.16)]';

/** Ниша подвала (`.ad-chip`): 28 в высоту, число жирным. */
const chip =
    'niche inline-flex h-7 items-center gap-1.25 rounded-pill px-2.25 text-xs whitespace-nowrap text-t-2';

function Chip({
    title,
    icon,
    value,
}: {
    title: string;
    icon: ReactNode;
    value: number;
}) {
    const zero = value === 0;
    return (
        <span title={title} className={cn(chip, zero && 'text-t-3')}>
            <span className="flex-none" aria-hidden="true">
                {icon}
            </span>
            {/* `title` чтецы не читают — подпись для них текстом. */}
            <span className="sr-only">{title}: </span>
            <b
                className={cn(
                    'num',
                    zero ? 'font-normal text-t-3' : 'font-semibold text-t-1'
                )}
            >
                {value}
            </b>
        </span>
    );
}

/** Название с подсвеченным совпадением поиска (`.ad-mk`). */
function Highlighted({
    text,
    range,
}: {
    text: string;
    range: [number, number] | null;
}) {
    if (!range) return text;
    const [from, to] = range;
    return (
        <>
            {text.slice(0, from)}
            <mark className="rounded-[3px] bg-acc/34 px-px text-t-1">
                {text.slice(from, to)}
            </mark>
            {text.slice(to)}
        </>
    );
}
