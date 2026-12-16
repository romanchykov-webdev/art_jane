import { PageActions } from '@/components/shared/shop/nav-actions';
import { ProductCard } from '@/components/shared/shop/product-card/product-card';
import { prisma } from '@/lib/prisma';
import { productCardSelect } from '@/lib/product-card-select';
import { cn } from '@/lib/utils';
import { getTranslations } from 'next-intl/server';
import { Link, redirect } from '@/i18n/navigation';
import { requireLocale } from '@/i18n/locale';

export const dynamic = 'force-dynamic';

type SearchParams = {
    [key: string]: string | string[] | undefined;
};

export default async function ShopPage({
    params,
    searchParams,
}: {
    params: Promise<{ locale: string }>;
    searchParams: Promise<SearchParams>;
}) {
    // Язык идёт в `redirect` — сначала проверка: незнакомый получает 404.
    const locale = requireLocale((await params).locale);
    const resolvedParams = await searchParams;
    const rawCategory = resolvedParams.category;

    if (Array.isArray(rawCategory)) {
        // `return`: TypeScript не сужает типы после `redirect` из next-intl
        return redirect({
            href: { pathname: '/shop', query: { category: rawCategory[0] } },
            locale,
        });
    }

    const activeCategory = rawCategory;

    const [categories, products] = await Promise.all([
        prisma.category.findMany({
            orderBy: { name: 'asc' },
        }),
        prisma.product.findMany({
            ...(activeCategory && {
                where: { category: { slug: activeCategory } },
            }),
            orderBy: { createdAt: 'desc' },
            select: productCardSelect,
        }),
    ]);

    const t = await getTranslations('shop.archive');

    // Фильтр — пилюли-чипы `b32`: стекло в покое, выбранная — акцентом.
    const chip = (active: boolean) =>
        cn(
            'glass inline-flex h-9.5 items-center rounded-pill px-5 font-jane text-[13px] tracking-[0.04em] uppercase transition-colors duration-150',
            active
                ? 'border-acc bg-acc font-semibold text-acc-on'
                : 'text-t-2 hover:text-t-1'
        );

    return (
        <div className="mx-auto w-full max-w-screen-2xl px-4 pt-10 pb-14 sm:px-6 sm:pt-14 sm:pb-18 lg:px-20 lg:pt-18 lg:pb-24">
            {/* Значки профиля, избранного и корзины — вариант А задачи 28:
                своя шапка каталога, в стиле меню главной. */}
            <div className="mb-6 hidden justify-end md:flex">
                <PageActions />
            </div>

            <div className="mb-10 text-center">
                <h1 className="mb-3.5 font-jane text-[25px] tracking-[0.08em] text-t-1 uppercase sm:text-[30px] lg:text-[40px]">
                    {t('title')}
                </h1>
                <p className="mx-auto max-w-[56ch] text-sm leading-[1.65] text-t-2 sm:text-[15px]">
                    {t('subtitle')}
                </p>
            </div>

            <nav
                aria-label={t('filters')}
                className="mb-11 flex flex-wrap items-center justify-center gap-2"
            >
                <Link
                    href="/shop"
                    aria-current={!activeCategory ? 'page' : undefined}
                    className={chip(!activeCategory)}
                >
                    {t('all')}
                </Link>
                {categories.map(category => (
                    <Link
                        key={category.id}
                        href={`/shop?category=${category.slug}`}
                        aria-current={
                            activeCategory === category.slug
                                ? 'page'
                                : undefined
                        }
                        className={chip(activeCategory === category.slug)}
                    >
                        {category.name}
                    </Link>
                ))}
            </nav>

            {products.length > 0 ? (
                <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
                    {products.map((product, index) => (
                        <ProductCard
                            key={product.id}
                            product={product}
                            priority={index < 3}
                        />
                    ))}
                </div>
            ) : (
                <div className="flex flex-col items-center justify-center py-24 text-center">
                    <p className="text-lg text-t-2">{t('emptyCategory')}</p>
                    <Link href="/shop" className="ds-tlink mt-4">
                        {t('resetFilter')}
                    </Link>
                </div>
            )}
        </div>
    );
}
