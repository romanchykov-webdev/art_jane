import { notFound } from 'next/navigation';

import { LogoGoHome } from '@/components/shared/logo-go-home';
import { PageActions } from '@/components/shared/shop/nav-actions';
import { ProductGallery } from '@/components/shared/product-page/product-gallery/product-gallery';
import { ProductInfo } from '@/components/shared/product-page/product-info';
import { ProductRecommendations } from '@/components/shared/product-page/product-recommendations';
import { prisma } from '@/lib/prisma';
import { getSimilarProducts } from '@/lib/similar-products';
import { findStorefrontProduct } from '@/lib/storefront-queries';
import { hasThreeSixty } from '@/lib/three-sixty';
import { StorageFolder } from '@/lib/supabase-paths';

/**
 * На каждый запрос, без кеша (задача 36, п. 4): у отложенной вещи до даты
 * выхода — «Страницы нет», а в назначенный час страница открывается сама,
 * без пересборки и без `revalidatePath`. Кешированная 404 держалась бы до
 * следующей пересборки.
 */
export const dynamic = 'force-dynamic';

interface ProductPageProps {
    params: Promise<{ locale: string; slug: string }>;
}

/**
 * Страница вещи — листы `b29` (в наличии) и `b30` (продана, забронирована).
 *
 * Две колонки — с 768, как было в коде (заметка `b29`): у оформления
 * заказа — с 1024. «Похожие вещи» запрашиваются до отрисовки, а не в
 * `Suspense`: от того, есть ли они, зависит плашка проданной вещи —
 * переход к пустому блоку не показывается (сценарий 3).
 */
export default async function ProductPage({ params }: ProductPageProps) {
    const { slug } = await params;

    // Не вышла (дата выхода в будущем) — для покупателя её нет: 404.
    const now = new Date();
    const product = await findStorefrontProduct(prisma, slug, now);

    if (!product) {
        notFound();
    }

    const similar = await getSimilarProducts(prisma, product, now);

    const productImages = [
        product.thumbnailFront,
        product.thumbnailBack,
    ].filter(Boolean) as string[];

    const productInfoData = {
        id: product.id,
        title: product.title,
        slug,
        thumbnailFront: product.thumbnailFront,
        price: product.price,
        description: product.description,
        size: product.size,
        status: product.status,
        category: product.category,
        socialLinks: product.socialLinks,
    };

    return (
        <div className="mx-auto w-full max-w-360 px-4 pt-12 pb-14 sm:px-6 sm:pt-16 sm:pb-18 lg:px-20 lg:py-24">
            <LogoGoHome
                classNameWrapper="mb-10 sm:mb-14 lg:mb-24"
                classNameLogo="items-center max-md:[&>span]:text-[26px]"
                actions={<PageActions />}
            />

            <div className="grid grid-cols-1 gap-10 md:grid-cols-2 md:gap-12 lg:gap-24">
                <ProductGallery
                    images={productImages}
                    title={product.title}
                    status={product.status}
                    hasThreeSixty={hasThreeSixty(
                        product.sequenceFolder,
                        product.sequenceFrameCount
                    )}
                    sequenceFolder={product.sequenceFolder as StorageFolder}
                    sequenceFrameCount={product.sequenceFrameCount}
                />

                <ProductInfo
                    product={productInfoData}
                    hasSimilar={similar.length > 0}
                />
            </div>

            <ProductRecommendations products={similar} />
        </div>
    );
}
