'use client';

import {
    CircleCheck,
    Info,
    LoaderCircle,
    OctagonX,
    TriangleAlert,
} from 'lucide-react';

import { Toaster as Sonner } from 'sonner';

type ToasterProps = React.ComponentProps<typeof Sonner>;

/**
 * Тост листов b28 и b47: стеклянная панель (blur 20) со скруглением плашки,
 * текст тёмный, вид сообщения говорит цвет значка — зелёный, красный,
 * янтарный или серый, — а не заливка всего тоста. Тост — сосед окна, а не
 * его ребёнок: стекло над затемнением законно, стекло в стекле нет.
 *
 * `unstyled` снимает оформление Sonner целиком — иначе его стили, лежащие
 * вне слоёв CSS, перебивали бы классы дизайн-системы.
 */
const Toaster = ({ ...props }: ToasterProps) => {
    return (
        <Sonner
            className="toaster group"
            position="top-center" // тосты всегда сверху
            icons={{
                success: <CircleCheck className="h-[18px] w-[18px]" />,
                info: <Info className="h-[18px] w-[18px]" />,
                warning: <TriangleAlert className="h-[18px] w-[18px]" />,
                error: <OctagonX className="h-[18px] w-[18px]" />,
                loading: (
                    <LoaderCircle className="h-[18px] w-[18px] animate-spin" />
                ),
            }}
            toastOptions={{
                unstyled: true,
                classNames: {
                    toast: 'glass ds-toast w-full',
                    title: 'ds-toast-t',
                    description: 'ds-toast-s',
                    icon: 'ds-toast-ico',
                    success: 'ds-toast--ok',
                    error: 'ds-toast--err',
                    warning: 'ds-toast--warn',
                    info: 'ds-toast--info',
                    loading: 'ds-toast--info',
                    actionButton: 'ds-btn ds-btn--primary ml-auto',
                    cancelButton: 'ds-btn ds-btn--ghost',
                },
            }}
            {...props}
        />
    );
};

export { Toaster };
