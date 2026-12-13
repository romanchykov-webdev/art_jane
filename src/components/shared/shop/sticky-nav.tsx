'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { cn } from '@/lib/utils';

import { NavActions } from './nav-actions';
import { UnitsCounter } from './units-counter';

interface Category {
    id: string;
    name: string;
    slug: string;
    _count: {
        products: number;
    };
}

/**
 * Липкое меню главной (лист `b33`). Подложка — плёнка стекла во всю
 * ширину (`StickyBar` в `page.tsx`), здесь — пилюли категорий и значки.
 *
 * Пилюли — рельеф, как вкладки задачи 23, но со своими размерами `b33`
 * (38 px): в покое — контур, наведение — вдавленная ниша, активная —
 * выступ из трёх слоёв. Переход 150 мс: полсекунды кнопка залипала.
 */
export function StickyNav({ categories }: { categories: Category[] }) {
    const t = useTranslations('shop.home');
    const [activeSlug, setActiveSlug] = useState<string | null>(null);

    // Скролл-спай — как был: линия на 106 px от верха, активна последняя
    // категория, чей верх её миновал; в самом верху — первая.
    useEffect(() => {
        if (categories.length === 0) return;

        const handleScroll = () => {
            const scrollPosition = window.scrollY + 106;

            let currentActive: string | null = null;

            for (const category of categories) {
                const section = document.getElementById(category.slug);
                if (!section) continue;

                if (section.offsetTop <= scrollPosition) {
                    currentActive = category.slug;
                }
            }

            if (!currentActive && window.scrollY < 100) {
                currentActive = categories[0].slug;
            }

            setActiveSlug(currentActive);
        };

        window.addEventListener('scroll', handleScroll, { passive: true });
        handleScroll();

        return () => window.removeEventListener('scroll', handleScroll);
    }, [categories]);

    return (
        <nav
            aria-label={t('categories')}
            className="no-scrollbar flex h-14 snap-x snap-proximity items-center gap-8 overflow-x-auto whitespace-nowrap"
        >
            {categories.map(category => {
                const active = activeSlug === category.slug;
                return (
                    <a
                        key={category.id}
                        href={`#${category.slug}`}
                        aria-current={active ? 'location' : undefined}
                        className={cn(
                            'relative inline-flex h-9.5 shrink-0 snap-start items-center rounded-pill border px-4.5 font-jane text-xs tracking-widest uppercase outline-none',
                            'transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-out',
                            'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-acc',
                            'active:translate-y-0 active:shadow-[inset_0_1px_3px_var(--well-deep)]',
                            active
                                ? 'raised -translate-y-px font-semibold duration-250'
                                : 'border-well-line bg-transparent text-t-2 hover:bg-well hover:text-t-1 hover:shadow-[inset_0_1px_3px_var(--well-deep),inset_0_-1px_0_var(--well-lip)]'
                        )}
                    >
                        {category.name}
                        <UnitsCounter
                            units={category._count.products}
                            inverted={active}
                            className="-top-1 right-0"
                        />
                    </a>
                );
            })}

            <NavActions />
        </nav>
    );
}
