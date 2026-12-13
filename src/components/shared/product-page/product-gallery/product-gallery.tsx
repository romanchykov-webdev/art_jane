'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import type { ProductStatus } from '@/generated/prisma';
import { StorageFolder } from '@/lib/supabase-paths';
import { cn } from '@/lib/utils';

// Импортируем наших "детей"
// import { GlassToggle } from './glass-toggle';
import { GlassTabs } from '../../glass-tabs';
import { PhotoViewer } from './photo-viewer';
import { Product3DView } from './product-3d-view';

import { Box, ImageIcon } from 'lucide-react';

interface ProductGalleryProps {
    images: string[];
    title: string;
    /** Бейдж на фото: продана — красный, забронирована — янтарный (`b30`). */
    status: ProductStatus;
    hasThreeSixty?: boolean;
    sequenceFolder?: StorageFolder;
    sequenceFrameCount?: number;
}

export function ProductGallery({
    images,
    title,
    status,
    hasThreeSixty = false,
    sequenceFolder,
    sequenceFrameCount,
}: ProductGalleryProps) {
    const t = useTranslations('product.gallery');
    const tStatus = useTranslations('shop.card');
    const [activeTab, setActiveTab] = useState<'photo' | '3d'>('photo');
    const [is3dInitialized, setIs3dInitialized] = useState(false);

    const is3dAvailable =
        !!sequenceFolder &&
        sequenceFrameCount != null &&
        sequenceFrameCount > 0;
    const tabs = [
        {
            id: 'photo',
            label: t('photo'),
            icon: <ImageIcon className="w-4 h-4" />,
        },
        {
            id: '3d',
            label: t('threeSixty'),
            icon: <Box className="w-4 h-4" />,
            disabled: !is3dAvailable,
        },
    ];

    const handleToggleMode = (mode: 'photo' | '3d') => {
        setActiveTab(mode);
        if (mode === '3d') {
            setIs3dInitialized(true);
        }
    };

    return (
        // Снизу — место под вкладки, свисающие с фото на 44 px (`b29`).
        <div className="relative mb-14 flex w-full flex-col gap-4 sm:mb-16">
            <div className="relative">
                <div className="md:sticky md:top-24 aspect-3/4 w-full rounded-2xl overflow-hidden bg-well relative group">
                    {/* Статус — в углу фото, угол повторяет скругление. */}
                    {status !== 'AVAILABLE' && (
                        <span
                            data-testid="product-badge"
                            className={cn(
                                'pr-badge z-30 font-jane',
                                status === 'SOLD'
                                    ? 'pr-badge--sold'
                                    : 'pr-badge--hold'
                            )}
                        >
                            {status === 'SOLD'
                                ? tStatus('sold')
                                : tStatus('reserved')}
                        </span>
                    )}

                    {/* РЕЖИМ: ФОТО */}
                    <div
                        className={cn(
                            'absolute inset-0 transition-opacity duration-500',
                            activeTab === 'photo'
                                ? 'opacity-100 z-20'
                                : 'opacity-0 z-0 pointer-events-none'
                        )}
                    >
                        <PhotoViewer images={images} title={title} />
                    </div>

                    {/* РЕЖИМ: 3D (Ленивая загрузка) */}
                    {is3dAvailable && is3dInitialized && (
                        <div
                            className={cn(
                                'absolute inset-0 bg-zinc-950 transition-opacity duration-500',
                                activeTab === '3d'
                                    ? 'opacity-100 z-20'
                                    : 'opacity-0 z-0 pointer-events-none'
                            )}
                        >
                            <Product3DView
                                folderName={sequenceFolder!}
                                frameCount={sequenceFrameCount!}
                                isActive={activeTab === '3d'}
                            />
                        </div>
                    )}
                </div>

                {/* ПЕРЕКЛЮЧАТЕЛЬ УПРАВЛЕНИЯ */}
                {hasThreeSixty && (
                    <GlassTabs
                        tabs={tabs}
                        activeTab={activeTab}
                        onChange={id => handleToggleMode(id as 'photo' | '3d')}
                        className="absolute opacity-90 -bottom-11 left-1/2 -translate-x-1/2 z-20"
                    />
                )}
            </div>
        </div>
    );
}
