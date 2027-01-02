'use client';

import { Check, FileText } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import Image from 'next/image';
import { useState } from 'react';

import {
    CardPhoto,
    type Side,
} from '@/components/shared/shop/product-card/card-photo';
import { draftGaps, type DraftCard as Draft } from '@/lib/panel-drafts';
import { cn } from '@/lib/utils';

import { PanelLink } from './leave-guard';

/**
 * Карточка черновика (`b42`): корпус и подиум — как у карточки вещи, но
 * вместо чисел — строка «чего не хватает» (избранного и корзин у
 * черновика быть не может). Пустое поле — тихой заглушкой: «Без
 * названия», «категории нет», «размер не указан», «цена не указана».
 *
 * Фото: обе стороны — витринное фото со стрелками; одна — половина
 * кадра с пометкой и «Спины нет» / «Лица нет»; ни одной — ниша
 * «Фотографий ещё нет». Карточка открывает черновик; удаления на ней
 * нет — только внутри (`b42`, «Решено 19 октября»).
 */
export function DraftCard({
    draft,
    highlight,
}: {
    draft: Draft;
    /** Совпавший с поиском отрезок названия — подсвечивается. */
    highlight: [number, number] | null;
}) {
    const t = useTranslations('panel.drafts.card');
    const format = useFormatter();
    const [side, setSide] = useState<Side>('front');
    const href = `/panel/drafts/${draft.id}`;
    const gaps = draftGaps(draft);
    const title = draft.title ?? t('noTitle');

    return (
        <article
            data-testid="draft-card"
            data-draft-id={draft.id}
            className="flex h-full w-full flex-col overflow-hidden rounded-2xl shadow-[var(--g-shade)] transition-[translate,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_14px_38px_-12px_rgba(69,42,8,0.3)] motion-reduce:transition-none motion-reduce:hover:translate-y-0"
        >
            {draft.thumbnailFront && draft.thumbnailBack ? (
                <CardPhoto
                    href={href}
                    title={title}
                    front={draft.thumbnailFront}
                    back={draft.thumbnailBack}
                    side={side}
                    onFlip={() =>
                        setSide(s => (s === 'front' ? 'back' : 'front'))
                    }
                    gone={false}
                    badge={null}
                    priority={false}
                    arrows="always"
                />
            ) : (
                <HalfPhoto
                    href={href}
                    front={draft.thumbnailFront}
                    back={draft.thumbnailBack}
                />
            )}

            <div className="glass relative z-10 -mt-7 flex grow flex-col gap-3.5 rounded-t-xl rounded-b-none border-b-0 px-4 pt-4 pb-3.5">
                <div className="flex items-end justify-between gap-3 max-sm:flex-col max-sm:items-start max-sm:gap-2">
                    <div className="min-w-0">
                        <span
                            className={cn(
                                'mb-1.25 block text-[10.5px] tracking-[0.16em] text-t-3 uppercase',
                                !draft.categoryName && 'opacity-60'
                            )}
                        >
                            {draft.categoryName ?? t('noCategory')}
                        </span>
                        <h3
                            className={cn(
                                'font-jane text-[15px] leading-[1.3] tracking-[0.02em] text-t-1',
                                !draft.title && 'text-t-3 italic'
                            )}
                        >
                            <PanelLink
                                href={href}
                                className="rounded-xs outline-none hover:text-acc-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acc"
                            >
                                <Highlighted text={title} range={highlight} />
                            </PanelLink>
                        </h3>
                        <p
                            className={cn(
                                'mt-1.5 text-xs text-t-3',
                                !draft.size && 'opacity-60'
                            )}
                        >
                            {draft.size
                                ? t('size', { size: draft.size })
                                : t('noSize')}
                        </p>
                    </div>
                    {draft.price === null ? (
                        <span className="text-[13px] whitespace-nowrap text-t-3 max-sm:self-end">
                            {t('noPrice')}
                        </span>
                    ) : (
                        <span className="num text-[19px] leading-[normal] font-bold whitespace-nowrap text-t-1 max-sm:self-end">
                            {format.number(draft.price / 100, {
                                style: 'currency',
                                currency: 'EUR',
                                minimumFractionDigits: 0,
                                maximumFractionDigits: 2,
                            })}
                        </span>
                    )}
                </div>

                <p
                    data-testid="draft-gaps"
                    className={cn(
                        'mt-auto text-xs leading-[1.55]',
                        gaps.length === 0
                            ? 'inline-flex items-center gap-1.5 text-ok'
                            : 'text-t-3'
                    )}
                >
                    {gaps.length === 0 ? (
                        <>
                            <Check
                                aria-hidden="true"
                                className="size-3.5 flex-none"
                                strokeWidth={2.6}
                            />
                            {t('ready')}
                        </>
                    ) : (
                        t.rich('missing', {
                            items: gaps.map(gap => t(`gaps.${gap}`)).join(', '),
                            b: chunks => (
                                <b className="font-semibold text-acc-text">
                                    {chunks}
                                </b>
                            ),
                        })
                    )}
                </p>
            </div>
        </article>
    );
}

/**
 * Неполная съёмка (`.dr-ph`): ниша с пунктиром снизу. Одна сторона —
 * левая половина кадра с пометкой «Лицо» / «Спина», справа — чего нет.
 * Ни одной — значок и «Фотографий ещё нет».
 */
function HalfPhoto({
    href,
    front,
    back,
}: {
    href: string;
    front: string | null;
    back: string | null;
}) {
    const t = useTranslations('panel.drafts.card');
    const src = front ?? back;

    return (
        // Ссылка для пальца и мыши; для клавиатуры и чтецов карточку
        // открывает название — двух одинаковых ссылок подряд не нужно.
        <PanelLink
            href={href}
            tabIndex={-1}
            aria-hidden="true"
            className="relative flex aspect-3/4 flex-col items-center justify-center gap-2.5 border-b border-dashed border-well-line bg-well p-5 text-center text-t-3 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-acc"
        >
            {src ? (
                <>
                    <span className="absolute inset-y-0 left-0 w-1/2 overflow-hidden">
                        <Image
                            src={src}
                            alt=""
                            fill
                            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 25vw, 12vw"
                            className="object-cover"
                        />
                    </span>
                    <span className="absolute top-0 left-0 z-2 inline-flex h-5.5 items-center rounded-tl-2xl rounded-br-lg bg-[color-mix(in_srgb,var(--t-1)_82%,transparent)] px-2.25 text-[10px] font-bold tracking-widest text-sub-base uppercase">
                        {front ? t('front') : t('back')}
                    </span>
                    <span className="relative ml-[50%] max-w-[20ch] text-[12.5px] leading-normal">
                        {front ? t('noBack') : t('noFront')}
                    </span>
                </>
            ) : (
                <>
                    <FileText
                        aria-hidden="true"
                        className="size-6.5"
                        strokeWidth={1.5}
                    />
                    <span className="max-w-[20ch] text-[12.5px] leading-normal">
                        {t('noPhotos')}
                    </span>
                </>
            )}
        </PanelLink>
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
