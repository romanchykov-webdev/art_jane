import { ProductStatus } from '@/generated/prisma';

// 1. То, что приходит из БД (Prisma)
export interface ProductCardData {
    id: string;
    title: string;
    slug: string;
    price: number;
    status: ProductStatus;
    /** Окончание брони; `null` — вещь не забронирована. */
    reservedUntil: Date | null;
    thumbnailFront: string;
    thumbnailBack: string;
    size: string;
    favoriteCount: number;
    category?: {
        name: string;
    } | null;
}

// 2. То, что мы храним в Zustand
export type StoreProduct = Pick<
    ProductCardData,
    'id' | 'title' | 'slug' | 'status' | 'price' | 'size' | 'thumbnailFront'
>;

// 3. Пропсы карточки
export interface ProductCardProps {
    product: ProductCardData;
    priority?: boolean;
}
