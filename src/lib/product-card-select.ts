import type { Prisma } from '@/generated/prisma';

/**
 * Поля вещи для карточки (`ProductCardData`) — один список на все запросы:
 * каталог, главная, «Загрузить ещё» и рекомендации на странице вещи. С
 * задачи 25 сюда входит `reservedUntil`: карточка показывает «Бронь до
 * 18:40».
 */
export const productCardSelect = {
    id: true,
    title: true,
    slug: true,
    price: true,
    status: true,
    reservedUntil: true,
    thumbnailFront: true,
    thumbnailBack: true,
    size: true,
    favoriteCount: true,
    category: { select: { name: true } },
} satisfies Prisma.ProductSelect;
