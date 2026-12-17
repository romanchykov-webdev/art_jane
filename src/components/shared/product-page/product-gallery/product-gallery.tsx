'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import type { ProductStatus } from '@/generated/prisma';
import { StorageFolder } from '@/lib/supabase-paths';
import { cn } from '@/lib/utils';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
    const handleToggleMode = (mode: 'photo' | '3d') => {
        setActiveTab(mode);
        if (mode === '3d') {
            setIs3dInitialized(true);
        }
    };

    return (
        // Снизу — место под вкладки, свисающие с фото на 44 px (`b29`).
        // Вкладки — `ui/tabs` в виде стекла (задача 29, `GlassTabs` снят).
        <Tabs
            value={activeTab}
            onValueChange={value => handleToggleMode(value as 'photo' | '3d')}
            className="relative mb-14 flex w-full flex-col gap-4 sm:mb-16"
        >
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
                    <ModeLayer
                        mode="photo"
                        tabbed={hasThreeSixty}
                        active={activeTab === 'photo'}
                    >
                        <PhotoViewer images={images} title={title} />
                    </ModeLayer>

                    {/* РЕЖИМ: 3D (Ленивая загрузка) */}
                    {is3dAvailable && is3dInitialized && (
                        <ModeLayer
                            mode="3d"
                            tabbed={hasThreeSixty}
                            active={activeTab === '3d'}
                            className="bg-zinc-950"
                        >
                            <Product3DView
                                folderName={sequenceFolder!}
                                frameCount={sequenceFrameCount!}
                                isActive={activeTab === '3d'}
                            />
                        </ModeLayer>
                    )}
                </div>

                {/* ПЕРЕКЛЮЧАТЕЛЬ УПРАВЛЕНИЯ */}
                {hasThreeSixty && (
                    <TabsList
                        variant="glass"
                        className="absolute -bottom-11 left-1/2 z-20 -translate-x-1/2"
                    >
                        <TabsTrigger value="photo">
                            <ImageIcon className="size-4" aria-hidden="true" />
                            {t('photo')}
                        </TabsTrigger>
                        <TabsTrigger value="3d" disabled={!is3dAvailable}>
                            <Box className="size-4" aria-hidden="true" />
                            {t('threeSixty')}
                        </TabsTrigger>
                    </TabsList>
                )}
            </div>
        </Tabs>
    );
}

interface ModeLayerProps {
    mode: 'photo' | '3d';
    /** Есть вкладки — слой становится их панелью (`tabpanel`). */
    tabbed: boolean;
    active: boolean;
    className?: string;
    children: React.ReactNode;
}

/**
 * Слой фото или 360° поверх другого: переключается прозрачностью, оба
 * остаются в DOM (`forceMount`), чтобы 360° не грузился заново. Скрытый
 * слой — `inert`: его не достать ни табом, ни экранным чтецом. Без 360°
 * вкладок нет, и панель без вкладки была бы ложной разметкой — тогда
 * слой простой `div`.
 */
function ModeLayer({
    mode,
    tabbed,
    active,
    className,
    children,
}: ModeLayerProps) {
    const layerClass = cn(
        'absolute inset-0 transition-opacity duration-500',
        active ? 'opacity-100 z-20' : 'opacity-0 z-0 pointer-events-none',
        className
    );

    if (!tabbed) return <div className={layerClass}>{children}</div>;

    return (
        <TabsContent
            value={mode}
            forceMount
            inert={!active}
            className={cn('mt-0 rounded-none', layerClass)}
        >
            {children}
        </TabsContent>
    );
}
