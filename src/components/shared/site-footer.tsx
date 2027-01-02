import { ArrowUpRight } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

import { Link } from '@/i18n/navigation';
import { SELLER, SOCIAL_LINKS } from '@/lib/site-info';

/**
 * Футер (лист `b51`, задача 28). Серверный: внутри только ссылки и текст.
 *
 * Две строки — логотип со слоганом и ссылки; ниже ©, имя продавца, Partita
 * IVA и почта. Цвета — токены страницы, стекла нет: футер лежит на
 * странице, а не плавает над ней, и тема переключается вместе с ней.
 *
 * На телефоне ссылки встают в две колонки по 44, а снизу запас 88 под
 * плавающие кнопки корзины и избранного (`mobile-fabs.tsx`, они до 768).
 * Запас стоит всегда: иначе низ страницы прыгал бы при первом добавлении
 * в корзину.
 *
 * Сведения о продавце и соцсети — `src/lib/site-info.ts`. Ставится в
 * `[locale]/layout.tsx` всем страницам, кроме оформления заказа
 * (`HideOnCheckout`), и в `global-not-found.tsx`.
 */
export async function SiteFooter() {
    const t = await getTranslations('common.footer');
    // Строкой: числом ICU отформатировал бы год с разрядкой — «2 026».
    const year = String(new Date().getFullYear());

    const link =
        'inline-flex min-h-11 items-center gap-1.5 border-b border-well-line text-sm whitespace-nowrap text-t-2 outline-none transition-colors duration-150 hover:text-t-1 focus-visible:text-t-1 focus-visible:underline sm:min-h-8 sm:border-b-0';

    return (
        <footer aria-label={t('label')} className="w-full">
            {/* Сетка каталога (`shop/page.tsx`): края футера — по краям
                карточек, а не 1184 борда (решение владельца 14 декабря). */}
            <div className="mx-auto w-full max-w-screen-2xl px-4 sm:px-6 lg:px-20">
                <div className="flex flex-col gap-5 border-t border-well-line pt-7 pb-[88px] sm:gap-6.5 sm:pt-9 md:pb-[26px]">
                    <div className="flex flex-col gap-5.5 lg:flex-row lg:items-start lg:justify-between lg:gap-8">
                        <div className="flex flex-col gap-1.5">
                            <span className="font-jane text-xl leading-none text-t-1 uppercase sm:text-[22px]">
                                Jane Art
                            </span>
                            <span className="text-[12.5px] leading-[normal] text-t-3">
                                {t('slogan')}
                            </span>
                        </div>

                        <nav
                            aria-label={t('links')}
                            className="grid w-full grid-cols-2 gap-x-4 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-x-7.5 sm:gap-y-2 lg:justify-end"
                        >
                            <Link href="/about" className={link}>
                                {t('about')}
                            </Link>
                            <Link href="/legal" className={link}>
                                {t('legal')}
                            </Link>
                            <Link href="/legal#contact" className={link}>
                                {t('contact')}
                            </Link>
                            {SOCIAL_LINKS.map(social => (
                                <a
                                    key={social.href}
                                    href={social.href}
                                    target="_blank"
                                    rel="noopener"
                                    className={link}
                                >
                                    {social.name}
                                    <span className="sr-only">
                                        {`, ${t('newTab')}`}
                                    </span>
                                    <ArrowUpRight
                                        aria-hidden="true"
                                        className="size-3 shrink-0 text-t-3"
                                        strokeWidth={2.2}
                                    />
                                </a>
                            ))}
                        </nav>
                    </div>

                    <div className="num flex flex-col items-start gap-1.5 text-xs leading-normal text-t-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4.5 sm:gap-y-2 sm:border-t sm:border-well-line sm:pt-4.5">
                        <span>{t('copyright', { year })}</span>
                        <span
                            data-testid="footer-seller"
                            className="flex flex-col items-start gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4.5 sm:gap-y-2"
                        >
                            <span>{SELLER.name}</span>
                            <span>{t('vat', { number: SELLER.vat })}</span>
                            <span>{SELLER.email}</span>
                        </span>
                    </div>
                </div>
            </div>
        </footer>
    );
}
