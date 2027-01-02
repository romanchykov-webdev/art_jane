'use client';

import { CanvasViewer } from '@/components/shared/canvas/canvas-viewer';
import { useCanvasSequence } from '@/hooks/use-canvas-sequence';
import {
    DeviceBreakpoint,
    getStoragePublicUrl,
    StorageFolder,
} from '@/lib/supabase-paths';
import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { Logo } from './logo';

interface HeroSequenceProps {
    folderName: StorageFolder;
    frameCount: number;
}

export const HeroSequence = ({ folderName, frameCount }: HeroSequenceProps) => {
    const t = useTranslations('common.brand');

    // 1. Настраиваем получение URL кадров
    const getFrameUrl = useCallback(
        (index: number, breakpoint: DeviceBreakpoint) => {
            const paddedIndex = String(index + 1).padStart(3, '0');
            const fileName = `${paddedIndex}.webp`;
            return getStoragePublicUrl(folderName, breakpoint, fileName);
        },
        [folderName]
    );

    // 2.  хук в режиме СКРОЛЛА
    const { canvasRef, trackRef, isLoaded, loadingProgress, hasError, retry } =
        useCanvasSequence({
            frameCount,
            getFrameUrl,
            mode: 'scroll',
        });

    return (
        // trackRef привязан к контейнеру 400vh
        <section ref={trackRef} className="relative w-full h-[400vh]">
            <div className="sticky top-0 h-screen w-full overflow-hidden flex flex-col items-center justify-center">
                {/* Логотип  */}
                {/* Логотип и слоган — цвет, разрядка и мягкая тень по b33,
                    размеры кода: лист рисует героя в уменьшенном окне
                    (решение владельца 13 декабря). */}
                <Logo
                    className="absolute left-0 right-0 top-4 md:top-8 [&>span]:tracking-[0.14em] [&>span]:text-shadow-[0_3px_12px_rgb(0_0_0/0.16)]"
                    size="lg"
                />

                {/* КАНВАС */}
                <CanvasViewer
                    canvasRef={canvasRef}
                    isLoaded={isLoaded}
                    loadingProgress={loadingProgress}
                    hasError={hasError}
                    onRetry={retry}
                />

                {/* Лозунг */}
                <div
                    className={`absolute inset-0 z-10 flex flex-col items-center justify-center pointer-events-none transition-opacity duration-1000 delay-300 ${
                        isLoaded ? 'opacity-100' : 'opacity-0'
                    }`}
                >
                    <h1 className="absolute bottom-8 md:bottom-12 left-0 right-0 z-20 text-[19px] md:text-[29px] lg:text-[42px] leading-[normal] text-center text-t-3 tracking-[0.16em] text-shadow-[0_3px_12px_rgb(0_0_0/0.12)] font-jane">
                        {t('slogan')}
                    </h1>
                </div>
            </div>
        </section>
    );
};
