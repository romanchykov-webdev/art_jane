'use client';

import { useTranslations } from 'next-intl';

import { SheetHeader, SheetTitle } from '@/components/ui/sheet';

/**
 * Общие части шторок корзины и избранного (листы `b26`, `b27`): шапка и
 * пустое состояние. Шторки — близнецы: та же шапка, тот же язык.
 */

interface SheetHeadProps {
    icon: React.ReactNode;
    title: string;
    /** Число строк в шторке; у пустой шторки счётчика нет. */
    count: number;
}

/**
 * Шапка: янтарный значок, заголовок заглавными, счётчик-ниша справа.
 * Счётчик считается из того же списка, что и строки, — один источник
 * правды (заметка `b26`). `pr-12` — место под круглую «закрыть» из
 * `ui/sheet`. Ниже 640 счётчик может уйти на вторую строку: «ИЗБРАННОЕ»
 * шрифтом jane вместе с ним в 358 не помещается.
 */
export function SheetHead({ icon, title, count }: SheetHeadProps) {
    const t = useTranslations('common');

    return (
        <SheetHeader className="flex-row flex-wrap items-center gap-3 space-y-0 border-b border-well-line pr-12 pb-4 text-left sm:flex-nowrap">
            <span className="flex-none text-acc-text [&_svg]:size-5">
                {icon}
            </span>
            <SheetTitle className="font-jane text-lg font-normal tracking-[0.08em] uppercase sm:text-[21px]">
                {title}
            </SheetTitle>
            {count > 0 && (
                <span
                    data-testid="sheet-count"
                    className="niche ml-auto rounded-full px-2.5 py-0.75 text-[11.5px] whitespace-nowrap text-t-2 sm:px-3 sm:py-1 sm:text-xs"
                >
                    {t('items', { count })}
                </span>
            )}
        </SheetHeader>
    );
}

interface SheetEmptyProps {
    icon: React.ReactNode;
    text: string;
    action: React.ReactNode;
}

/** Пустая шторка: значок в нише, фраза `b26` / `b27`, одна кнопка. */
export function SheetEmpty({ icon, text, action }: SheetEmptyProps) {
    return (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
            <span className="niche inline-flex size-18 items-center justify-center rounded-full text-t-3 [&_svg]:size-7.5">
                {icon}
            </span>
            <p className="max-w-[24ch] text-[15px] text-t-2">{text}</p>
            {action}
        </div>
    );
}
