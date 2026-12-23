'use client';

import { ChevronLeft, ChevronRight, TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Image from 'next/image';
import { useRef, useState, type ReactNode } from 'react';

import { Link } from '@/i18n/navigation';
import { isSideSwipe } from '@/lib/swipe';
import { cn } from '@/lib/utils';

export type Side = 'front' | 'back';

interface Props {
    /** Страница вещи; `null` — фото никуда не ведёт (панель, задача 34). */
    href: string | null;
    title: string;
    front: string;
    back: string;
    side: Side;
    onFlip: () => void;
    /** Продана или забронирована — фото обесцвечено (`b31`). */
    gone: boolean;
    /** `stale` — истёкшая бронь, только в панели (`b40`): полая пунктирная. */
    badge: { text: string; tone: 'sold' | 'hold' | 'stale' } | null;
    priority: boolean;
    /**
     * Стрелки: на витрине — только у мыши и при наведении; в панели —
     * всегда, и на телефоне тоже (`b40`, расхождение сознательное):
     * владелец ими проверяет, что обе фотографии встали правильно.
     */
    arrows?: 'hover' | 'always';
    /**
     * Правый верхний угол фото — только в панели: плашка даты выхода
     * отложенной вещи (задача 36, `b40`). Бейдж статуса — в левом.
     */
    corner?: ReactNode;
}

const SIZES = '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw';

/**
 * Фото карточки: лицо и спина, бейдж статуса, стрелки и свайп (`b31`).
 *
 * Стрелки — стеклянные кружки на фото, только у мыши (`hover: hover`),
 * появляются при наведении на карточку или фокусе с клавиатуры. На сенсорном экране
 * стрелок нет: сторона листается свайпом (сценарий 6). Ссылка на вещь и
 * стрелки — соседи, а не вложены друг в друга: кнопка внутри ссылки — это
 * неверная разметка, и нажатие уводило бы на страницу вещи.
 */
export function CardPhoto({
    href,
    title,
    front,
    back,
    side,
    onFlip,
    gone,
    badge,
    priority,
    arrows = 'hover',
    corner,
}: Props) {
    const t = useTranslations('shop.card');
    const [loaded, setLoaded] = useState({ front: false, back: false });

    // Свайп: только палец. `touch-pan-y` отдаёт браузеру прокрутку
    // страницы, горизонтальный жест достаётся нам.
    const start = useRef<{ x: number; y: number } | null>(null);
    const swiped = useRef(false);

    const onPointerDown = (e: React.PointerEvent) => {
        swiped.current = false;
        if (e.pointerType !== 'touch') return;
        start.current = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: React.PointerEvent) => {
        const from = start.current;
        start.current = null;
        if (!from) return;
        if (isSideSwipe(e.clientX - from.x, e.clientY - from.y)) {
            swiped.current = true;
            onFlip();
        }
    };
    const onPointerCancel = () => {
        start.current = null;
    };
    // Палец, отпущенный после свайпа, не должен открыть страницу вещи.
    // Флаг сбрасывается при следующем касании: если браузер клика после
    // жеста не прислал, следующее настоящее нажатие не потеряется.
    const onClickCapture = (e: React.MouseEvent) => {
        if (!swiped.current) return;
        swiped.current = false;
        e.preventDefault();
        e.stopPropagation();
    };

    const image = (which: Side) => (
        <Image
            src={which === 'front' ? front : back}
            alt={which === 'front' ? title : t('backAlt', { title })}
            priority={priority}
            fill
            sizes={SIZES}
            onLoad={() => setLoaded(prev => ({ ...prev, [which]: true }))}
            className={cn(
                'object-cover transition-opacity duration-500',
                gone && 'grayscale-75',
                side === which && (loaded[which] || priority)
                    ? gone
                        ? 'opacity-82'
                        : 'opacity-100'
                    : 'opacity-0'
            )}
        />
    );

    const arrow = cn(
        'glass absolute top-1/2 z-12 size-8.5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-pill text-t-1 transition-opacity duration-200 focus-visible:shadow-[var(--focus-ring)] outline-none',
        arrows === 'always'
            ? 'inline-flex'
            : 'hidden opacity-0 [@media(hover:hover)]:inline-flex group-hover/card:opacity-100 focus-visible:opacity-100'
    );

    const photos = (
        <>
            {!loaded[side] && !priority && (
                <span className="absolute inset-0 animate-pulse bg-well" />
            )}
            {image('front')}
            {image('back')}
        </>
    );

    return (
        <div
            data-testid="card-photo"
            data-side={side}
            className="relative aspect-3/4 touch-pan-y overflow-hidden bg-well"
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onClickCapture={onClickCapture}
        >
            {href === null ? (
                <div className="absolute inset-0">{photos}</div>
            ) : (
                <Link
                    href={href}
                    className="absolute inset-0 block"
                    draggable={false}
                >
                    {photos}
                </Link>
            )}

            {badge && (
                <span
                    data-testid="card-badge"
                    className={cn(
                        'pr-badge font-jane',
                        badge.tone === 'sold'
                            ? 'pr-badge--sold'
                            : badge.tone === 'hold'
                              ? 'pr-badge--hold'
                              : 'pr-badge--stale'
                    )}
                >
                    {badge.tone === 'stale' && (
                        <TriangleAlert
                            className="size-3.25"
                            strokeWidth={2}
                            aria-hidden="true"
                        />
                    )}
                    {badge.text}
                </span>
            )}

            {corner}

            <button
                type="button"
                aria-label={t('otherSide')}
                onClick={onFlip}
                className={cn(arrow, 'left-2.5')}
            >
                <ChevronLeft className="size-3.75" strokeWidth={2.2} />
            </button>
            <button
                type="button"
                aria-label={t('otherSide')}
                onClick={onFlip}
                className={cn(arrow, 'right-2.5')}
            >
                <ChevronRight className="size-3.75" strokeWidth={2.2} />
            </button>
        </div>
    );
}
