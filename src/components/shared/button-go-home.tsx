import { cn } from '@/lib/utils';
import { HomeIcon } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import { ComponentPropsWithoutRef } from 'react';

interface ButtonGoHomeProps
    extends Omit<ComponentPropsWithoutRef<typeof Link>, 'href'> {
    size?: 'sm' | 'md' | 'lg';
    href?: string;
}

const iconSizes = {
    sm: 'size-6',
    md: 'size-10',
    lg: 'size-[38px] max-md:size-6.5',
} as const;

/**
 * Кнопка «Домой» (лист `b35`, `.pf-home`): янтарный круг 80, на телефоне
 * 56, значок в цвет текста на акценте. Цвета и тень — токены основной
 * кнопки (`.ds-btn--primary`), а не прежние `amber-500` и `amber-600`.
 * Общая для профиля, страницы вещи и оформления.
 */
export function ButtonGoHome({
    className,
    size = 'md',
    href = '/',
    ...props
}: ButtonGoHomeProps) {
    const t = useTranslations('common.nav');

    return (
        <Link
            aria-label={t('home')}
            {...props}
            href={href}
            className={cn(
                'pointer-events-auto flex size-20 flex-none items-center justify-center rounded-pill bg-acc text-acc-on shadow-[0_2px_10px_rgba(245,158,11,0.32)] outline-none max-md:size-14',
                'transition-colors duration-150 hover:bg-acc/85 focus-visible:shadow-(--focus-ring)',
                className
            )}
        >
            <HomeIcon
                className={iconSizes[size]}
                strokeWidth={1.8}
                aria-hidden="true"
            />
        </Link>
    );
}
