import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';

import {
    AboutPhoto,
    JaneQuote,
    SectionTitle,
    Translation,
    aboutText,
    eyebrow,
    sectionGrid,
} from '@/components/shared/about/about-parts';
import { PageNav } from '@/components/shared/page-nav';
import { ProductCard } from '@/components/shared/shop/product-card/product-card';
import { Link } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { ABOUT_PHOTOS } from '@/lib/about-photos';
import { STORY_SLUGS, findStoryProducts } from '@/lib/about-products';
import { prisma } from '@/lib/prisma';

// Карточки «Вещей из рассказа» показывают живой статус вещи: продана,
// забронирована — как каталог, без кеша.
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { locale } = await params;
    if (!hasLocale(routing.locales, locale)) return {};

    const t = await getTranslations({ locale, namespace: 'about.metadata' });
    return { title: t('title'), description: t('description') };
}

const STEPS = [1, 2, 3, 4, 5] as const;

/**
 * «О художнице» — лист `b49` (задача 33, шаг К6). Рассказ о Jane как о
 * человеке: знакомство, «История», «Как рождается вещь», «Подпись и
 * коробка», «Нарисует под вас» (`#custom`), «Вещи из рассказа», внизу
 * «Написать Jane»; ниже — общий футер из раскладки.
 *
 * Стекла два: плёнка навигации и подпись поверх фото. Остальное стоит
 * прямо на подложке. Слова Jane — на языке оригинала с нашим переводом.
 *
 * «Написать Jane» до К8 ведёт в «Связь» на «Документах» — сообщений с
 * сайта ещё нет, и подписи у кнопок говорят про почту (решение владельца
 * 20 декабря). В К8 — сообщение владельцу и тексты листа.
 */
export default async function AboutPage() {
    const t = await getTranslations('about');

    // Только вышедшие (задача 36): отложенной вещи покупатель не видит.
    const products = await findStoryProducts(
        prisma,
        [STORY_SLUGS.guardianCat, STORY_SLUGS.ilMioMondo],
        new Date()
    );
    const guardianCat = products.find(p => p.slug === STORY_SLUGS.guardianCat);
    const ilMioMondo = products.find(p => p.slug === STORY_SLUGS.ilMioMondo);

    // Фото знакомства: исходник от Jane, пока его нет — фото Guardian Cat
    // из базы, а без вещи — место под фото.
    const heroPhoto = ABOUT_PHOTOS.hero
        ? { src: ABOUT_PHOTOS.hero, alt: t('photos.hero') }
        : guardianCat
          ? { src: guardianCat.thumbnailFront, alt: guardianCat.title }
          : null;

    const primary = 'ds-btn ds-btn--primary';
    const ghost = 'ds-btn ds-btn--ghost';

    return (
        <div className="mx-auto flex w-full max-w-296 flex-col gap-28 px-8 pt-6 max-lg:gap-22 max-lg:px-6 max-lg:pt-5 max-sm:gap-16 max-sm:px-3.5 max-sm:pt-3">
            <PageNav current="about" />

            {/* ── знакомство ── */}
            <header className="-mt-10 grid grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] items-center gap-18 max-lg:-mt-6 max-lg:gap-9 max-md:mt-0 max-md:grid-cols-1">
                <div className="flex min-w-0 flex-col gap-6.5">
                    <span className={eyebrow}>{t('hero.eyebrow')}</span>
                    <h1 className="m-0 font-jane text-[168px] leading-[0.84] tracking-[0.02em] text-t-1 uppercase max-lg:text-[112px] max-sm:text-[88px]">
                        {t('hero.name')}
                    </h1>
                    <p className="m-0 max-w-[34ch] text-[19px] leading-[1.6] text-pretty text-t-1 max-lg:text-[17px] max-md:max-w-none max-sm:text-base">
                        {t('hero.lead')}
                    </p>
                    <JaneQuote
                        source={t('hero.source')}
                        original={t('hero.original')}
                        translation={t('hero.translation')}
                    />
                    <div className="flex flex-wrap gap-3">
                        <Link
                            href="/shop"
                            className={`${primary} px-7.5 max-sm:flex-[1_1_100%]`}
                        >
                            {t('hero.shop')}
                        </Link>
                        {/* Якорь на этой же странице — обычная ссылка. */}
                        <a
                            href="#custom"
                            className={`${ghost} px-7.5 max-sm:flex-[1_1_100%]`}
                        >
                            {t('hero.custom')}
                        </a>
                    </div>
                </div>

                <figure className="relative m-0 aspect-4/5 overflow-hidden rounded-3xl bg-well shadow-(--g-shade) max-md:order-first max-md:aspect-[4/4.4]">
                    {heroPhoto ? (
                        <Image
                            src={heroPhoto.src}
                            alt={heroPhoto.alt}
                            fill
                            preload
                            sizes="(max-width: 767px) 100vw, (max-width: 1183px) 45vw, 520px"
                            className="object-cover object-top"
                        />
                    ) : (
                        <AboutPhoto
                            photo="hero"
                            sizes="(max-width: 767px) 100vw, 520px"
                            className="size-full"
                        />
                    )}
                    {/* Подпись говорит о том, что на снимке, — без снимка
                        (место под фото) ей не о чем говорить. */}
                    {heroPhoto ? (
                        <figcaption className="glass absolute right-4 bottom-4 left-4 w-fit max-w-[calc(100%-32px)] rounded-xl px-4 py-2.5 text-[12.5px] leading-[1.45] text-t-1">
                            {t.rich('hero.chip', {
                                b: chunks => (
                                    <b className="font-semibold">{chunks}</b>
                                ),
                            })}
                        </figcaption>
                    ) : null}
                </figure>
            </header>

            {/* ── история ── */}
            <section aria-labelledby="about-story" className={sectionGrid}>
                <SectionTitle
                    id="about-story"
                    title={t('story.title')}
                    sub={t('story.sub')}
                />
                <div className="flex min-w-0 flex-col gap-8">
                    <p className={aboutText}>{t('story.p1')}</p>
                    <JaneQuote
                        source={t('story.loveSource')}
                        original={t('story.loveOriginal')}
                        translation={t('story.loveTranslation')}
                    />
                    <p className={aboutText}>{t('story.p2')}</p>
                    <JaneQuote
                        source={t('story.uniqueSource')}
                        original={t('story.uniqueOriginal')}
                        translation={t('story.uniqueTranslation')}
                    />
                    {/* Крупная фраза RushZone — одна на всю страницу: без
                        букв с акцентами, их в шрифте нет. `lang="it"` —
                        для чтеца; в Shantell Sans его не уводит
                        `display-rushzone` (исключение, задача 46). */}
                    <figure className="m-0 flex flex-col gap-3.5 py-2">
                        <blockquote
                            lang="it"
                            className="display-rushzone m-0 font-jane text-[50px] leading-[1.04] tracking-[0.03em] text-balance text-t-1 uppercase max-lg:text-[40px] max-sm:text-[30px]"
                        >
                            {t.rich('story.pull', {
                                accent: chunks => (
                                    <span className="text-acc-text">
                                        {chunks}
                                    </span>
                                ),
                            })}
                        </blockquote>
                        <Translation className="text-[15px]">
                            {t('story.pullTranslation')}
                        </Translation>
                    </figure>
                    <p className={`${aboutText} text-t-2`}>{t('story.p3')}</p>
                </div>
            </section>

            {/* ── как рождается вещь ── */}
            <section aria-labelledby="about-making">
                <div className={`${sectionGrid} mb-8`}>
                    <SectionTitle id="about-making" title={t('making.title')} />
                    <p className={`${aboutText} self-end text-t-2`}>
                        {t('making.text')}
                    </p>
                </div>
                {/* Ниже 1024 пять шагов в ряд — кадры шириной в палец:
                    ряд становится лентой без полосы прокрутки, а понять,
                    что она листается, даёт срезанный кромкой кадр
                    (решение владельца 14 ноября). */}
                <ol className="no-scrollbar m-0 grid list-none grid-cols-5 gap-4 p-0 max-lg:flex max-lg:snap-x max-lg:snap-mandatory max-lg:overflow-x-auto">
                    {STEPS.map(step => (
                        <li
                            key={step}
                            className="flex min-w-0 flex-col gap-3 max-lg:flex-[0_0_200px] max-lg:snap-start max-sm:basis-37.5"
                        >
                            <AboutPhoto
                                photo={`step${step}`}
                                sizes="(max-width: 639px) 150px, (max-width: 1023px) 200px, 210px"
                                className="aspect-3/4 rounded-2xl"
                            />
                            <div className="flex items-baseline gap-2.5">
                                <b className="num text-[13px] font-bold text-acc-text">
                                    {step}
                                </b>
                                <span className="text-[13.5px] leading-[1.45] text-t-1">
                                    {t(`making.steps.${step}`)}
                                </span>
                            </div>
                        </li>
                    ))}
                </ol>
                {guardianCat ? (
                    <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
                        <p className="m-0 max-w-[60ch] text-[13.5px] leading-[1.6] text-t-2">
                            {t('making.inCatalog', {
                                title: guardianCat.title,
                            })}
                        </p>
                        <Link
                            href={`/product/${guardianCat.slug}`}
                            className="inline-flex min-h-11 items-center gap-2 text-[13px] font-semibold tracking-[0.06em] text-acc-text uppercase outline-none hover:underline hover:underline-offset-4 focus-visible:underline focus-visible:underline-offset-4"
                        >
                            {t('making.open')}
                            <ArrowRight
                                aria-hidden="true"
                                className="size-3.5"
                                strokeWidth={2.2}
                            />
                        </Link>
                    </div>
                ) : null}
            </section>

            {/* ── подпись и коробка ── */}
            <section aria-labelledby="about-pack" className={sectionGrid}>
                <SectionTitle
                    id="about-pack"
                    title={t('pack.title')}
                    sub={t('pack.sub')}
                />
                <div className="flex min-w-0 flex-col gap-8">
                    <p className={aboutText}>{t('pack.text')}</p>
                    <div className="grid grid-cols-2 gap-4">
                        {(
                            [
                                ['box', t('pack.box')],
                                ['set', t('pack.set')],
                            ] as const
                        ).map(([photo, caption]) => (
                            <figure key={photo} className="m-0">
                                <AboutPhoto
                                    photo={photo}
                                    sizes="(max-width: 1023px) 50vw, 400px"
                                    className="aspect-4/5 rounded-2xl"
                                />
                                <figcaption className="mt-2.5 text-[12.5px] leading-normal text-t-3">
                                    {caption}
                                </figcaption>
                            </figure>
                        ))}
                    </div>
                </div>
            </section>

            {/* ── свой заказ — единственный выделенный блок ── */}
            <section
                id="custom"
                aria-labelledby="about-custom"
                className="grid scroll-mt-6 grid-cols-2 items-center gap-14 rounded-3xl border border-acc/26 bg-acc/9 p-12 max-lg:grid-cols-1 max-lg:gap-8 max-lg:p-8 max-sm:px-4.5 max-sm:py-5.5"
            >
                <div className="grid grid-cols-2 items-end gap-3">
                    {(
                        [
                            ['pug', t('custom.pug')],
                            ['pugBag', t('custom.pugBag')],
                        ] as const
                    ).map(([photo, caption]) => (
                        <figure key={photo} className="m-0">
                            <AboutPhoto
                                photo={photo}
                                sizes="(max-width: 1023px) 50vw, 260px"
                                className="aspect-3/4 rounded-2xl"
                            />
                            <figcaption className="mt-2.5 text-[12.5px] leading-normal text-t-3">
                                {caption}
                            </figcaption>
                        </figure>
                    ))}
                </div>
                <div className="flex min-w-0 flex-col gap-5.5">
                    <span className={eyebrow}>{t('custom.eyebrow')}</span>
                    <h2
                        id="about-custom"
                        className="m-0 font-jane text-[40px] leading-[1.08] tracking-[0.04em] text-t-1 uppercase max-lg:text-[34px] max-sm:text-[28px]"
                    >
                        {t('custom.title')}
                    </h2>
                    <p className={aboutText}>{t('custom.text')}</p>
                    <JaneQuote
                        source={t('custom.source')}
                        original={t('custom.original')}
                        translation={t('custom.translation')}
                    />
                    <div className="flex flex-wrap gap-3">
                        <Link
                            href="/legal#contact"
                            className={`${primary} px-8.5 max-sm:flex-[1_1_100%]`}
                        >
                            {t('custom.cta')}
                        </Link>
                    </div>
                    <p className="m-0 max-w-[46ch] text-[12.5px] leading-[1.55] text-t-3">
                        {t('custom.note')}
                    </p>
                </div>
            </section>

            {/* ── вещи из рассказа: вещи нет — карточки нет, нет обеих —
                блока нет ── */}
            {products.length > 0 ? (
                <section aria-labelledby="about-items">
                    <div className={`${sectionGrid} mb-8`}>
                        <SectionTitle
                            id="about-items"
                            title={t('items.title')}
                        />
                        {guardianCat && ilMioMondo ? (
                            <p className={`${aboutText} self-end text-t-2`}>
                                {t('items.text')}
                            </p>
                        ) : null}
                    </div>
                    <div className="grid grid-cols-3 items-start gap-6 max-lg:grid-cols-2 max-sm:grid-cols-1">
                        {products.map(product => (
                            <ProductCard key={product.id} product={product} />
                        ))}
                        {/* Надпись со спины Il Mio Mondo — только рядом с
                            самой вещью. */}
                        {ilMioMondo ? (
                            <figure className="m-0 flex flex-col gap-3 max-lg:col-span-full max-lg:grid max-lg:grid-cols-[200px_minmax(0,1fr)] max-lg:items-center max-lg:gap-5 max-sm:grid-cols-[120px_minmax(0,1fr)]">
                                <AboutPhoto
                                    photo="inscription"
                                    sizes="(max-width: 639px) 120px, (max-width: 1023px) 200px, 360px"
                                    className="aspect-3/4 rounded-2xl"
                                />
                                <figcaption className="m-0 text-[12.5px] leading-normal text-t-3">
                                    <b className="font-semibold text-t-1">
                                        {t('items.tileTitle')}
                                    </b>
                                    <br />
                                    {t('items.tileText')}
                                </figcaption>
                            </figure>
                        ) : null}
                    </div>
                    <div className="mt-8 flex justify-center">
                        <Link href="/shop" className={`${ghost} px-7`}>
                            {t('items.all')}
                        </Link>
                    </div>
                </section>
            ) : null}

            {/* ── написать Jane — над общим футером ── */}
            <section
                aria-labelledby="about-write"
                className="flex flex-wrap items-center justify-between gap-6 pt-14 pb-16 max-sm:pt-9 max-sm:pb-10"
            >
                <div className="flex max-w-[52ch] flex-col gap-1.5">
                    <span
                        id="about-write"
                        className="text-[11.5px] font-bold tracking-[0.14em] text-t-3 uppercase"
                    >
                        {t('write.title')}
                    </span>
                    <p className="m-0 text-sm leading-[1.6] text-t-2">
                        {t('write.text')}
                    </p>
                </div>
                <Link
                    href="/legal#contact"
                    className={`${primary} max-sm:w-full`}
                >
                    {t('write.cta')}
                </Link>
            </section>
        </div>
    );
}
