import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getFormatter, getTranslations } from 'next-intl/server';
import { Fragment } from 'react';

import {
    LegalDocument,
    type LegalDocumentSection,
} from '@/components/shared/legal/legal-document';
import { PageNav } from '@/components/shared/page-nav';
import { routing } from '@/i18n/routing';
import { legalVersionDate } from '@/lib/legal';
import { SELLER } from '@/lib/site-info';
import { cn } from '@/lib/utils';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { locale } = await params;
    if (!hasLocale(routing.locales, locale)) return {};

    const t = await getTranslations({ locale, namespace: 'legal.metadata' });
    return { title: t('title'), description: t('description') };
}

/** Абзац раздела — мера чтения, как на «О художнице», кегль 15. */
function P({
    children,
    quiet = false,
}: {
    children: React.ReactNode;
    quiet?: boolean;
}) {
    return (
        <p
            className={cn(
                'm-0 max-w-(--measure) text-[15px] leading-(--leading) text-pretty',
                quiet ? 'text-t-2' : 'text-t-1'
            )}
        >
            {children}
        </p>
    );
}

/** Список «название — значение»; на телефоне — столбиком. */
function Facts({
    rows,
}: {
    rows: readonly (readonly [string, React.ReactNode])[];
}) {
    const cell = 'm-0 border-b border-well-line py-2.75 text-sm leading-[1.55]';
    return (
        <dl className="m-0 grid grid-cols-[170px_minmax(0,1fr)] border-t border-well-line max-sm:grid-cols-1">
            {rows.map(([term, value]) => (
                <Fragment key={term}>
                    <dt
                        className={cn(
                            cell,
                            'pr-4 text-t-3 max-sm:border-b-0 max-sm:pb-0'
                        )}
                    >
                        {term}
                    </dt>
                    <dd className={cn(cell, 'text-t-1')}>{value}</dd>
                </Fragment>
            ))}
        </dl>
    );
}

/**
 * «Документы» — лист `b50` (задача 33, шаг К6): одна страница, восемь
 * разделов с якорями (`#seller` … `#contact`), по умолчанию свёрнуты.
 *
 * Тексты — с листа версии 88 дословно, с правками 16 ноября и 5 декабря.
 * Розовые пометки «юристу» и «подтвердить» на сайт не идут — это записки
 * владельцу, они в чек-листе запуска. Сведения о продавце — из
 * `site-info.ts`, как в футере: пока заглушки борда.
 *
 * До К8 в «Связи» нет строки «Сообщение с сайта» — сообщений ещё нет
 * (решение владельца 20 декабря).
 */
export default async function LegalPage() {
    const t = await getTranslations('legal');
    const tFooter = await getTranslations('common.footer');
    const format = await getFormatter();

    const version = legalVersionDate();
    // День с месяцем и год — порознь: целиком русская дата получает хвост
    // «г.», которого на листе нет (как в карточке заказа).
    const updated = t('updated', {
        dayMonth: format.dateTime(version, {
            day: 'numeric',
            month: 'long',
            timeZone: 'UTC',
        }),
        year: format.dateTime(version, { year: 'numeric', timeZone: 'UTC' }),
    });

    const b = (chunks: React.ReactNode) => <b>{chunks}</b>;
    const mail = (chunks: React.ReactNode) => (
        <a
            href={`mailto:${SELLER.email}`}
            className="underline decoration-well-line underline-offset-3 transition-colors duration-150 hover:decoration-current"
        >
            {chunks}
        </a>
    );

    const sections: LegalDocumentSection[] = [
        {
            id: 'seller',
            title: t('sections.seller.title'),
            sub: t('sections.seller.sub'),
            body: (
                <>
                    <P>{t('seller.intro')}</P>
                    <Facts
                        rows={[
                            [t('seller.name'), SELLER.name],
                            [t('seller.legalForm'), SELLER.legalForm],
                            [t('seller.address'), SELLER.address],
                            [
                                t('seller.vat'),
                                tFooter('vat', { number: SELLER.vat }),
                            ],
                            [t('seller.rea'), SELLER.rea],
                            [
                                t('seller.email'),
                                t.rich('seller.emailValue', {
                                    email: SELLER.email,
                                    link: mail,
                                }),
                            ],
                            [
                                t('seller.phone'),
                                t('seller.phoneValue', {
                                    phone: SELLER.phone,
                                }),
                            ],
                        ]}
                    />
                </>
            ),
        },
        {
            id: 'payment',
            title: t('sections.payment.title'),
            sub: t('sections.payment.sub'),
            body: (
                <>
                    <P>{t('payment.p1')}</P>
                    <P>{t('payment.p2')}</P>
                    <P>{t('payment.p3')}</P>
                </>
            ),
        },
        {
            id: 'delivery',
            title: t('sections.delivery.title'),
            sub: t('sections.delivery.sub'),
            body: (
                <>
                    <P>{t('delivery.p1')}</P>
                    <P>{t('delivery.p2')}</P>
                    <P quiet>{t('delivery.p3')}</P>
                </>
            ),
        },
        {
            id: 'returns',
            title: t('sections.returns.title'),
            sub: t('sections.returns.sub'),
            body: (
                <>
                    <P>{t.rich('returns.p1', { b })}</P>
                    <P>{t('returns.p2')}</P>
                    <Facts
                        rows={[
                            [t('returns.returnAddress'), SELLER.returnAddress],
                        ]}
                    />
                    <P>{t('returns.p3')}</P>
                    <P>{t.rich('returns.p4', { b })}</P>
                </>
            ),
        },
        {
            id: 'custom',
            title: t('sections.custom.title'),
            sub: t('sections.custom.sub'),
            body: (
                <>
                    <P>{t('custom.p1')}</P>
                    <P>{t('custom.p2')}</P>
                    <P quiet>{t('custom.p3')}</P>
                </>
            ),
        },
        {
            id: 'reviews',
            title: t('sections.reviews.title'),
            sub: t('sections.reviews.sub'),
            body: (
                <>
                    {(
                        [
                            'who',
                            'what',
                            'reply',
                            'decides',
                            'wait',
                            'reject',
                            'removed',
                            'rejected',
                            'block',
                            'report',
                        ] as const
                    ).map(key => (
                        <P key={key}>{t.rich(`reviews.${key}`, { b })}</P>
                    ))}
                    <P quiet>{t('reviews.messages')}</P>
                </>
            ),
        },
        {
            id: 'data',
            title: t('sections.data.title'),
            sub: t('sections.data.sub'),
            body: (
                <Facts
                    rows={[
                        [t('data.controller'), t('data.controllerValue')],
                        [t('data.order'), t('data.orderValue')],
                        [t('data.messages'), t('data.messagesValue')],
                        [t('data.purpose'), t('data.purposeValue')],
                        [t('data.processors'), t('data.processorsValue')],
                        [t('data.transfer'), t('data.transferValue')],
                        [t('data.retention'), t('data.retentionValue')],
                        [
                            t('data.cookie'),
                            t.rich('data.cookieValue', {
                                code: chunks => (
                                    <code className="font-mono text-[12.5px] text-acc-text">
                                        {chunks}
                                    </code>
                                ),
                            }),
                        ],
                        [t('data.rights'), t('data.rightsValue')],
                    ]}
                />
            ),
        },
        {
            id: 'contact',
            title: t('sections.contact.title'),
            sub: t('sections.contact.sub'),
            body: (
                <Facts
                    rows={[
                        [
                            t('contact.email'),
                            t.rich('contact.emailValue', {
                                email: SELLER.email,
                                link: mail,
                            }),
                        ],
                    ]}
                />
            ),
        },
    ];

    return (
        <div className="mx-auto flex w-full max-w-296 flex-col gap-18 px-8 pt-6 pb-18 max-lg:px-6 max-lg:pt-5 max-lg:pb-14 max-sm:px-3.5 max-sm:pt-3 max-sm:pb-10">
            <PageNav />

            <LegalDocument
                tocTitle={t('toc')}
                tocLabel={t('tocLabel')}
                sections={sections}
                head={
                    <header className="flex max-w-(--measure) flex-col gap-4">
                        <span className="text-xs font-bold tracking-[0.16em] text-acc-text uppercase">
                            {t('eyebrow')}
                        </span>
                        <h1 className="m-0 font-jane text-[56px] leading-none tracking-[0.04em] text-t-1 uppercase max-sm:text-[38px]">
                            {t('title')}
                        </h1>
                        <p className="m-0 text-base leading-(--leading) text-t-2">
                            {t('sub')}
                        </p>
                        <span className="text-[12.5px] text-t-3">
                            {updated}
                        </span>
                    </header>
                }
            />
        </div>
    );
}
