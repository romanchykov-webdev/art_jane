import { getTranslations } from 'next-intl/server';

import { Link } from '@/i18n/navigation';

/**
 * Страница 404 (лист `b48`, задача 28) в двух состояниях: `page` — битый
 * адрес, «Страницы нет»; `item` — несуществующая вещь, «Вещи больше нет».
 * Вёрстка общая, различаются слова: `[locale]/not-found.tsx` и
 * `global-not-found.tsx` показывают первое, `product/[slug]/not-found.tsx`
 * — второе (`notFound()` аргументов не принимает, рендерится ближайшая
 * граница).
 *
 * Плашки и стекла нет: число, черта, заголовок, строка и кнопка стоят прямо
 * на странице. Число тише заголовка — смысл несут слова. Всё появляется
 * разом за 0,35 с (`.nf-appear` в `globals.css`), а при уменьшенном
 * движении экран стоит готовым сразу. Кнопка на главную — на компьютере
 * она единственный выход с экрана.
 */
export async function NotFoundView({ variant }: { variant: 'page' | 'item' }) {
    const t = await getTranslations('common.notFound');

    return (
        <div className="flex grow flex-col items-center justify-center px-4.5 py-9 sm:px-8 sm:py-14">
            <div className="nf-appear flex w-full max-w-[560px] flex-col items-center text-center">
                <p className="font-jane text-[110px] leading-[0.82] tracking-[-0.04em] whitespace-nowrap text-t-1 opacity-16 select-none sm:text-[270px]">
                    404
                </p>

                <div
                    aria-hidden="true"
                    className="mt-4.5 mb-5 h-1 w-35 rounded-pill bg-acc sm:mt-6.5 sm:mb-7 sm:h-[5px] sm:w-50"
                />

                <div className="flex flex-col items-center gap-4">
                    <h1 className="font-jane text-[25px] leading-[normal] tracking-[0.05em] text-t-1 uppercase sm:text-[34px]">
                        {t(`${variant}.title`)}
                    </h1>
                    <p className="max-w-[34ch] text-[14.5px] leading-[1.65] text-t-2">
                        {t(`${variant}.text`)}
                    </p>
                    <Link
                        href="/"
                        className="ds-btn ds-btn--primary mt-1.5 px-8.5 font-jane"
                    >
                        {t('goHome')}
                    </Link>
                </div>
            </div>
        </div>
    );
}
