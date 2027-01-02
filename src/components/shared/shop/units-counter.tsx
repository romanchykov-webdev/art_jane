import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

interface UnitsCounterProps extends ComponentProps<'span'> {
    units: number;
    className?: string;
    /** На активной пилюле счётчик тёмный, чтобы не слиться с янтарём. */
    inverted?: boolean;
}

/**
 * Счётчик вещей в категории — на пилюле липкого меню и у заголовка секции
 * (`.hm-count`, лист `b33`): янтарная таблетка с бликом по верхней грани.
 * Цифры — заголовочным шрифтом, как на борде, где счётчик наследует шрифт
 * пилюли (решение владельца 31 декабря); вес — 700, а не 900 `font-jane`.
 */
export function UnitsCounter({
    units,
    className,
    inverted,
    ...props
}: UnitsCounterProps) {
    return (
        <span
            className={cn(
                'num absolute inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-pill px-1.25 font-jane text-[10.5px] font-bold tracking-normal',
                'shadow-[0_1px_3px_rgba(69,42,8,0.28),inset_0_1px_0_rgba(255,255,255,0.45)]',
                inverted ? 'bg-t-1 text-sub-base' : 'bg-acc text-acc-on',
                className
            )}
            {...props}
        >
            {units}
        </span>
    );
}
