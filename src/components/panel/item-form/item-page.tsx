import type { ReactNode } from 'react';

/**
 * Раскладка страницы вещи в панели (`b41`): заголовок и форма в одну
 * колонку до 980. У правки справа колонка «Состояние» (решение владельца
 * 23 декабря: колонка сбоку — только у правки), ниже 1024 — под формой.
 */
export function ItemPage({
    title,
    aside,
    children,
}: {
    title: string;
    aside?: ReactNode;
    children: ReactNode;
}) {
    return (
        <div className="mx-auto w-full max-w-screen-2xl px-4 pt-7.5 pb-22.5 md:px-8 lg:px-12">
            <h1 className="mb-6 font-jane text-[22px] tracking-[0.08em] break-words text-t-1 uppercase sm:text-[26px] lg:text-[32px]">
                {title}
            </h1>
            {aside ? (
                <div className="grid items-start gap-7 lg:grid-cols-[minmax(0,980px)_minmax(300px,380px)]">
                    <div className="min-w-0">{children}</div>
                    {aside}
                </div>
            ) : (
                <div className="max-w-245">{children}</div>
            )}
        </div>
    );
}
