'use client';

import { ChevronDown, Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';

import { AnimatePresence, motion, type Variants } from 'framer-motion';
import { toast } from 'sonner';

import { getMoreProductsByCategory } from '@/actions/shop';
import { ProductCard } from '@/components/shared/shop/product-card/product-card';
import { Button } from '@/components/ui/button';
import { SECTION_PREVIEW, sectionControls } from '@/lib/home-section';
import { cn } from '@/lib/utils';
import { ProductCardData } from '@/types/product';

import { UnitsCounter } from './units-counter';

/** Сколько вещей догружает «Загрузить ещё». */
const FETCH_LIMIT = 4;

/** Сетка секции: 1 / 2 / 4, как в коде (`b33`). */
const GRID = 'grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4';

interface CategorySectionProps {
    categoryId: string;
    categoryName: string;
    categorySlug: string;
    initialProducts: ProductCardData[];
    /** Все вещи категории, включая проданные (сценарий 5). */
    totalAvailable: number;
}

const containerVariants: Variants = {
    collapsed: {
        height: 0,
        opacity: 1,
        transition: {
            height: { duration: 0.8, ease: [0.04, 0.62, 0.23, 0.98] as const },
            opacity: { duration: 0.4 },
        },
    },
    expanded: {
        height: 'auto',
        opacity: 1,
        transition: {
            height: { duration: 0.5, ease: [0.04, 0.62, 0.23, 0.98] as const },
            opacity: { duration: 0.3 },
        },
    },
};

const cardVariants: Variants = {
    collapsed: { y: 20, opacity: 0, scale: 0.95 },
    expanded: (index: number) => ({
        y: 0,
        opacity: 1,
        scale: 1,
        transition: {
            type: 'spring' as const,
            stiffness: 100,
            damping: 15,
            // задержка сбрасывается для каждой новой загруженной партии
            delay: (index % FETCH_LIMIT) * 0.1,
        },
    }),
};

/**
 * Секция категории на главной (лист `b33`): первые четыре вещи,
 * «Показать все (N)», «Свернуть», «Загрузить ещё (N)», «Загрузка…».
 * Какие кнопки видны — `sectionControls` (сценарий 5).
 */
export function CategorySection({
    categoryId,
    categoryName,
    categorySlug,
    initialProducts,
    totalAvailable,
}: CategorySectionProps) {
    const t = useTranslations('shop.section');
    const [products, setProducts] =
        useState<ProductCardData[]>(initialProducts);
    const [isExpanded, setIsExpanded] = useState(false);
    const [isPending, startTransition] = useTransition();

    // Защита от бесконечной кнопки: сервер отдал меньше, чем просили, —
    // данных больше нет.
    const [hasMore, setHasMore] = useState(totalAvailable > SECTION_PREVIEW);

    const staticProducts = products.slice(0, SECTION_PREVIEW);
    const remainingProducts = products.slice(SECTION_PREVIEW);

    const controls = sectionControls({
        total: totalAvailable,
        loaded: products.length,
        expanded: isExpanded,
        hasMore,
    });

    const loadMoreProducts = async () => {
        const result = await getMoreProductsByCategory(
            categoryId,
            products.length,
            FETCH_LIMIT
        );

        if (result.success) {
            setProducts(prev => [...prev, ...result.data]);
            if (result.data.length < FETCH_LIMIT) setHasMore(false);
        } else {
            // Текст — из словаря (`b28`): `result.error` — служебная строка
            // сервера по-английски, покупателю она ни к чему.
            toast.error(t('loadError'), { description: t('loadErrorHint') });
        }
    };

    const handleToggle = () => {
        if (isExpanded) {
            setIsExpanded(false);
            return;
        }

        setIsExpanded(true);

        // Первое раскрытие — сразу грузим первую порцию.
        if (products.length === SECTION_PREVIEW && hasMore) {
            startTransition(loadMoreProducts);
        }
    };

    const handleLoadMore = () => {
        startTransition(loadMoreProducts);
    };

    const loading = (
        <>
            <Loader2 className="animate-spin" />
            {t('loading')}
        </>
    );

    return (
        <section id={categorySlug} className="w-full scroll-mt-24 pt-16">
            <h2 className="relative mb-7 inline-block font-jane text-lg leading-[normal] font-bold tracking-[0.06em] text-t-1 uppercase sm:text-xl lg:text-2xl">
                {categoryName}
                <UnitsCounter
                    data-testid="section-count"
                    units={totalAvailable}
                    className="-top-0.75 -right-6.5"
                />
            </h2>

            <div className={GRID}>
                {staticProducts.map((product, index) => (
                    <ProductCard
                        key={product.id}
                        product={product}
                        priority={index < 2 && !isExpanded}
                    />
                ))}
            </div>

            <AnimatePresence initial={false}>
                {isExpanded && remainingProducts.length > 0 && (
                    <motion.div
                        key="accordion-content"
                        variants={containerVariants}
                        initial="collapsed"
                        animate="expanded"
                        exit="collapsed"
                        className="overflow-hidden pb-5"
                    >
                        <div className={cn(GRID, 'relative pt-10')}>
                            {remainingProducts.map((product, index) => (
                                <motion.div
                                    key={product.id}
                                    custom={index}
                                    variants={cardVariants}
                                    initial="collapsed"
                                    animate="expanded"
                                    layout
                                    className="flex"
                                >
                                    <ProductCard product={product} />
                                </motion.div>
                            ))}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {(controls.toggle || controls.loadMore) && (
                <div className="mt-8.5 flex flex-wrap items-center justify-center gap-3">
                    {controls.loadMore && (
                        <Button
                            variant="outline"
                            onClick={handleLoadMore}
                            disabled={isPending}
                            className="px-8"
                        >
                            {isPending
                                ? loading
                                : t('loadMore', {
                                      count: controls.loadMore.count,
                                  })}
                        </Button>
                    )}

                    {controls.toggle && (
                        <Button
                            variant="outline"
                            onClick={handleToggle}
                            disabled={isPending}
                            aria-expanded={isExpanded}
                            className="px-8"
                        >
                            {isPending && !controls.loadMore ? (
                                loading
                            ) : (
                                <>
                                    {controls.toggle.kind === 'showAll'
                                        ? t('showAll', {
                                              count: controls.toggle.count,
                                          })
                                        : t('collapse')}
                                    <ChevronDown
                                        className={cn(
                                            'transition-transform duration-300',
                                            isExpanded && 'rotate-180'
                                        )}
                                    />
                                </>
                            )}
                        </Button>
                    )}
                </div>
            )}
        </section>
    );
}
