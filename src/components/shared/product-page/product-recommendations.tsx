import { getTranslations } from 'next-intl/server';

import { ProductCard } from '@/components/shared/shop/product-card/product-card';
import { SIMILAR_ID } from '@/lib/product-page-actions';
import type { ProductCardData } from '@/types/product';

interface ProductRecommendationsProps {
    products: ProductCardData[];
}

/**
 * «Похожие вещи» под страницей вещи (`b29`): заголовок по центру и сетка
 * карточек 1 / 2 / 4. Подбор — `getSimilarProducts`; пустой список — блока
 * нет, и плашка проданной не зовёт к нему (сценарий 3).
 */
export async function ProductRecommendations({
    products,
}: ProductRecommendationsProps) {
    if (products.length === 0) return null;

    const t = await getTranslations('product');

    return (
        <section
            id={SIMILAR_ID}
            className="mt-16 scroll-mt-6 border-t border-well-line pt-12 lg:mt-24 lg:pt-16"
        >
            <h2 className="mb-10 text-center font-jane text-2xl tracking-[0.06em] text-t-1 uppercase sm:text-3xl">
                {t('similar')}
            </h2>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
                {products.map(product => (
                    <ProductCard key={product.id} product={product} />
                ))}
            </div>
        </section>
    );
}
