'use client';

import { X } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import Image from 'next/image';
import { useState } from 'react';

import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { StoreProduct } from '@/types/product';

interface SheetItemCardProps {
    item: StoreProduct;
    onRemove: () => void;
    /** Подпись кнопки удаления: «Убрать из корзины» / «…из избранного». */
    removeLabel: string;
    /** Действие перед кнопкой удаления: «В корзину» или бейдж статуса. */
    actionSlot?: React.ReactNode;
    /** `li` — в списке шторки; профиль кладёт строку в сетку `div`. */
    as?: 'li' | 'div';
}

/**
 * Строка шторки корзины и избранного (листы `b26`, `b27`): ниша внутри
 * стеклянной шторки — стекло поверх стекла запрещено. Фото 84 × 112
 * (68 × 92 ниже 640), название, размер, внизу цена и действия. Кнопка
 * удаления нейтральная (`.ds-x`): убрать вещь — рутинное и обратимое
 * действие, красный в языке проекта значит потерю навсегда.
 */
export function SheetItemCard({
    item,
    onRemove,
    removeLabel,
    actionSlot,
    as: Row = 'div',
}: SheetItemCardProps) {
    const t = useTranslations('common.sheet');
    const format = useFormatter();
    const [isImageLoading, setIsImageLoading] = useState(true);

    return (
        <Row className="niche flex gap-3.5 rounded-xl p-2.5">
            <Link
                href={`/product/${item.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                tabIndex={-1}
                aria-hidden="true"
                className="relative block h-23 w-17 flex-none overflow-hidden rounded-lg bg-well sm:h-28 sm:w-21"
            >
                <Image
                    src={item.thumbnailFront}
                    alt=""
                    fill
                    sizes="84px"
                    onLoad={() => setIsImageLoading(false)}
                    className={cn(
                        'object-cover transition-opacity duration-500',
                        isImageLoading ? 'opacity-0' : 'opacity-100'
                    )}
                />
            </Link>

            <div className="flex min-w-0 flex-1 flex-col">
                <Link
                    href={`/product/${item.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-jane text-[15px] leading-[1.3] text-t-1 transition-colors hover:text-acc-text sm:text-base"
                >
                    {item.title}
                </Link>
                {item.size && (
                    <p className="mt-1.5 text-[12.5px] leading-[normal] text-t-3">
                        {t('size', { size: item.size })}
                    </p>
                )}

                <div className="mt-auto flex items-center justify-between gap-2.5 pt-2.5 max-sm:flex-wrap">
                    <span className="num text-base leading-[normal] font-semibold text-t-1">
                        {format.number(item.price / 100, {
                            style: 'currency',
                            currency: 'EUR',
                            minimumFractionDigits: 0,
                            maximumFractionDigits: 2,
                        })}
                    </span>
                    <span className="flex items-center gap-2">
                        {actionSlot}
                        <button
                            type="button"
                            onClick={onRemove}
                            aria-label={removeLabel}
                            className="ds-x"
                        >
                            <X
                                className="h-[15px] w-[15px]"
                                aria-hidden="true"
                            />
                        </button>
                    </span>
                </div>
            </div>
        </Row>
    );
}
