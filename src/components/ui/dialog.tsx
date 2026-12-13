'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import * as React from 'react';

import { cn } from '@/lib/utils';

/**
 * Окно листа b0: одно стекло высоты «шторка» (blur 40) поверх затемнения
 * `--dim`. Всё внутри окна — ниши, не стекло: стекла в стекле не бывает.
 * Ширина 420, поля 26, скругление `--r-2xl` — как у окна входа на борде.
 * «Закрыть» — круглая 32 с зоной нажатия 44 × 44 (`.ds-x`).
 * Два затемнения друг на друге запрещены: окно, открытое из окна,
 * подменяет его, а не всплывает поверх.
 *
 * Окно не выше видимой области — `100dvh` минус поля по 16 сверху и снизу:
 * при крупном масштабе браузера или на низком телефоне низ иначе уходил за
 * край без прокрутки. Прокручивается не само окно, а тело внутри
 * (`data-slot="dialog-body"`), поэтому «закрыть» остаётся на месте. Тело
 * держит раскладку окна — сетку с промежутком 16; поля по 4 с
 * отрицательным отступом оставляют место кольцу фокуса, которое иначе
 * обрезала бы прокрутка.
 */
const Dialog = DialogPrimitive.Root;

const DialogTrigger = DialogPrimitive.Trigger;

const DialogPortal = DialogPrimitive.Portal;

const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
    React.ElementRef<typeof DialogPrimitive.Overlay>,
    React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
    <DialogPrimitive.Overlay
        ref={ref}
        className={cn(
            'fixed inset-0 z-50 bg-(--dim) data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
            className
        )}
        {...props}
    />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

const DialogContent = React.forwardRef<
    React.ElementRef<typeof DialogPrimitive.Content>,
    React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>
>(({ className, children, ...props }, ref) => {
    const t = useTranslations('common.actions');

    return (
        <DialogPortal>
            <DialogOverlay />
            <DialogPrimitive.Content
                ref={ref}
                className={cn(
                    'glass glass--sheet fixed left-[50%] top-[50%] z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[420px] translate-x-[-50%] translate-y-[-50%] flex-col overflow-hidden rounded-3xl p-[26px] text-t-1 duration-200 max-sm:px-[18px] max-sm:py-5 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%]',
                    className
                )}
                {...props}
            >
                <div
                    data-slot="dialog-body"
                    className="-m-1 grid min-h-0 gap-4 overflow-y-auto overscroll-contain p-1"
                >
                    {children}
                </div>
                <DialogPrimitive.Close className="ds-x absolute right-5 top-5">
                    <X className="h-[15px] w-[15px]" aria-hidden="true" />
                    <span className="sr-only">{t('close')}</span>
                </DialogPrimitive.Close>
            </DialogPrimitive.Content>
        </DialogPortal>
    );
});
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogHeader = ({
    className,
    ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
    <div
        className={cn(
            'flex flex-col space-y-1.5 text-center sm:text-left',
            className
        )}
        {...props}
    />
);
DialogHeader.displayName = 'DialogHeader';

const DialogFooter = ({
    className,
    ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
    <div
        className={cn(
            'flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2',
            className
        )}
        {...props}
    />
);
DialogFooter.displayName = 'DialogFooter';

const DialogTitle = React.forwardRef<
    React.ElementRef<typeof DialogPrimitive.Title>,
    React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
    <DialogPrimitive.Title
        ref={ref}
        className={cn(
            'text-lg font-semibold leading-tight text-t-1',
            className
        )}
        {...props}
    />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
    React.ElementRef<typeof DialogPrimitive.Description>,
    React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
    <DialogPrimitive.Description
        ref={ref}
        className={cn('text-[13px] leading-[1.55] text-t-2', className)}
        {...props}
    />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
    Dialog,
    DialogPortal,
    DialogOverlay,
    DialogClose,
    DialogTrigger,
    DialogContent,
    DialogHeader,
    DialogFooter,
    DialogTitle,
    DialogDescription,
};
