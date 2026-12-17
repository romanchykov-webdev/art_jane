import { cn } from '@/lib/utils';
import { ComponentPropsWithoutRef } from 'react';

interface LogoProps extends ComponentPropsWithoutRef<'div'> {
    size?: 'sm' | 'md' | 'lg';
    text?: string;
}

const textSizes = {
    sm: 'text-sm',
    md: 'text-2xl',
    lg: 'text-4xl',
} as const;

export function Logo({
    className,
    size = 'md',
    text = 'Jane Art',
    ...props
}: LogoProps) {
    // Цвет — первый уровень текста, тень — тёплая, как у логотипа на
    // `b29` и `b11` (`.su-logo`), вместо прежних `zinc-800` и серой
    // `text-shadow-lg/30`. В тёмной теме текст светлеет вместе с токеном.
    return (
        <div
            className={cn(
                'pointer-events-none z-20 flex justify-center text-t-1',
                className
            )}
            {...props}
        >
            <span
                className={cn(
                    'text-center font-jane font-black tracking-widest uppercase text-shadow-[0_4px_10px_rgb(69_42_8/0.28)]',
                    textSizes[size]
                )}
            >
                {text}
            </span>
        </div>
    );
}
