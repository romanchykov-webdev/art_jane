import { HeroSequence } from '@/components/shared/hero-sequence';
import { CategorySection } from '@/components/shared/shop/category-section';
import { StickyNav } from '@/components/shared/shop/sticky-nav';
import { SECTION_PREVIEW } from '@/lib/home-section';
import { prisma } from '@/lib/prisma';
import { productCardSelect } from '@/lib/product-card-select';
import { StorageFolder } from '@/lib/supabase-paths';
import { getTranslations } from 'next-intl/server';

export const dynamic = 'force-dynamic';

export default async function Home() {
    // 1. ОПТИМИЗАЦИЯ: Выполняем запросы параллельно через Promise.all
    const [categoriesWithProducts, settings] = await Promise.all([
        // Запрос 1: Категории и товары
        prisma.category.findMany({
            orderBy: { name: 'asc' },
            select: {
                id: true,
                name: true,
                slug: true,
                _count: {
                    select: {
                        products: true,
                    },
                },
                products: {
                    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
                    take: SECTION_PREVIEW,
                    select: productCardSelect,
                },
            },
        }),
        // Запрос 2: Глобальные настройки витрины
        prisma.siteSettings
            .findUnique({
                where: { id: 'global' },
            })
            .catch(err => {
                console.error(
                    '[DATABASE_ERROR] Failed to fetch site settings:',
                    err
                );
                return null;
            }),
    ]);

    // 2. ФОЛЛБЭКИ: Если настроек еще нет в базе, используем дефолтные значения
    const sequenceFolder: StorageFolder =
        (settings?.heroSequenceFolder as StorageFolder) ?? 'sequence';
    const sequenceFrameCount = settings?.heroSequenceFrameCount ?? 174;

    const t = await getTranslations('shop.home');

    return (
        <>
            {/* Клиентский Canvas*/}
            <HeroSequence
                folderName={sequenceFolder}
                frameCount={sequenceFrameCount}
            />

            {/* Липкое меню (b33): плёнка стекла во всю ширину — блюр 12 и
                saturate(180%), рамка только снизу; содержимое — в том же
                контейнере, что и сетка, поэтому первая пилюля стоит над
                краем первой карточки. */}
            <div className="glass glass--film sticky top-0 z-40 w-full rounded-none border-x-0 border-t-0 shadow-[inset_0_1px_0_var(--g-edge),0_8px_24px_-16px_rgba(69,42,8,0.45)]">
                <div className="max-w-screen-2xl mx-auto px-4 md:px-8 lg:px-12">
                    <StickyNav categories={categoriesWithProducts} />
                </div>
            </div>

            {/* РЕНДЕР КАТЕГОРИЙ */}
            <div className="w-full max-w-screen-2xl mx-auto px-4 md:px-8 lg:px-12 pb-24">
                {categoriesWithProducts.length > 0 ? (
                    <div className="flex flex-col gap-12">
                        {categoriesWithProducts.map(category => (
                            <CategorySection
                                key={category.id}
                                categoryId={category.id}
                                categoryName={category.name}
                                categorySlug={category.slug}
                                initialProducts={category.products}
                                totalAvailable={category._count.products}
                            />
                        ))}
                    </div>
                ) : (
                    <div className="py-32 text-center">
                        <p className="text-sm tracking-wide text-t-2 uppercase">
                            {t('empty')}
                        </p>
                    </div>
                )}
            </div>
        </>
    );
}
