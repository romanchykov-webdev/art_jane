'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Image from 'next/image';
import { useRef, useState } from 'react';

import { Link } from '@/i18n/navigation';
import { isSideSwipe } from '@/lib/swipe';
import { cn } from '@/lib/utils';

export type Side = 'front' | 'back';

interface Props {
    href: string;
    title: string;
    front: string;
    back: string;
    side: Side;
    onFlip: () => void;
    /** Продана или забронирована — фото обесцвечено (`b31`). */
    gone: boolean;
    badge: { text: string; tone: 'sold' | 'hold' } | null;
    priority: boolean;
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

    const arrow =
        'glass absolute top-1/2 z-12 hidden size-8.5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-pill text-t-1 opacity-0 transition-opacity duration-200 [@media(hover:hover)]:inline-flex group-hover/card:opacity-100 focus-visible:opacity-100 focus-visible:shadow-[var(--focus-ring)] outline-none';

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
            <Link
                href={href}
                className="absolute inset-0 block"
                draggable={false}
            >
                {!loaded[side] && !priority && (
                    <span className="absolute inset-0 animate-pulse bg-well" />
                )}
                {image('front')}
                {image('back')}
            </Link>

            {badge && (
                <span
                    data-testid="card-badge"
                    className={cn(
                        'pr-badge font-jane',
                        badge.tone === 'sold'
                            ? 'pr-badge--sold'
                            : 'pr-badge--hold'
                    )}
                >
                    {badge.text}
                </span>
            )}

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
