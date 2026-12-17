'use client';

import * as React from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';

import { cn } from '@/lib/utils';

/**
 * Вкладки-таблетки листа b0: полоса-ниша (`.ds-seg niche`), выбранная
 * вкладка — выступ. Нажимаемое — таблетка; подписи заглавными,
 * заголовочным шрифтом.
 *
 * **Выступ переезжает плавно** (решение владельца, задача 13, «Ответы
 * владельца», пункт 3): это не фон выбранной вкладки, а отдельный слой
 * `.ds-seg-ink` под вкладками, который `TabsList` ставит по размеру и
 * месту выбранной и двигает при смене. Работает и в строку, и в столбик
 * (вкладки профиля на телефоне), скругление берёт у самой вкладки. При
 * `prefers-reduced-motion` переход снимает общее правило в `globals.css`:
 * выступ встаёт на место без движения.
 *
 * Пока слой не поставлен — до загрузки скрипта, — выступ рисует сама
 * выбранная вкладка (`.ds-seg:not([data-ink])` в `globals.css`).
 *
 * **Два вида полосы** (`variant` у `TabsList`):
 * - `niche` — по умолчанию: ниша внутри стекла (окно входа, профиль);
 * - `glass` — вкладки «Фото / 360°» на странице вещи (`b29`, `.pr-tabs`):
 *   полоса сама стекло-панель, потому что лежит не в стекле, а у края
 *   снимка; вкладки ниже и мельче (34, шрифт 12), ширина по подписи.
 *   Решение владельца по задаче 29.
 */
const Tabs = TabsPrimitive.Root;

type TabsListProps = React.ComponentPropsWithoutRef<
    typeof TabsPrimitive.List
> & {
    variant?: 'niche' | 'glass';
};

const TabsList = React.forwardRef<
    React.ElementRef<typeof TabsPrimitive.List>,
    TabsListProps
>(({ className, children, variant = 'niche', ...props }, forwardedRef) => {
    const listRef = React.useRef<HTMLDivElement | null>(null);
    const inkRef = React.useRef<HTMLSpanElement | null>(null);

    const setListRef = React.useCallback(
        (node: HTMLDivElement | null) => {
            listRef.current = node;
            if (typeof forwardedRef === 'function') {
                forwardedRef(node);
            } else if (forwardedRef) {
                forwardedRef.current = node;
            }
        },
        [forwardedRef]
    );

    React.useLayoutEffect(() => {
        const list = listRef.current;
        const ink = inkRef.current;
        if (!list || !ink) return;

        const place = () => {
            const active = list.querySelector<HTMLElement>(
                '[role="tab"][data-state="active"]'
            );
            if (!active) {
                list.removeAttribute('data-ink');
                return;
            }

            ink.style.width = `${active.offsetWidth}px`;
            ink.style.height = `${active.offsetHeight}px`;
            ink.style.transform = `translate(${active.offsetLeft}px, ${active.offsetTop}px)`;
            ink.style.borderRadius = getComputedStyle(active).borderRadius;

            if (!list.hasAttribute('data-ink')) {
                // Первая постановка — без переезда из левого верхнего угла:
                // место применяется до того, как включится переход.
                void ink.offsetWidth;
                list.setAttribute('data-ink', '');
            }
        };

        place();

        // Смена вкладки — атрибут `data-state` у кнопок; размеры — при
        // смене ширины экрана, шрифта, подписи со счётчиком.
        const mutations = new MutationObserver(place);
        mutations.observe(list, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: ['data-state'],
        });

        const resizes = new ResizeObserver(place);
        resizes.observe(list);
        list.querySelectorAll('[role="tab"]').forEach(tab =>
            resizes.observe(tab)
        );

        return () => {
            mutations.disconnect();
            resizes.disconnect();
        };
    }, []);

    return (
        <TabsPrimitive.List
            ref={setListRef}
            className={cn(
                'ds-seg',
                variant === 'glass' ? 'ds-seg--glass glass' : 'niche',
                className
            )}
            {...props}
        >
            <span ref={inkRef} aria-hidden="true" className="ds-seg-ink" />
            {children}
        </TabsPrimitive.List>
    );
});
TabsList.displayName = TabsPrimitive.List.displayName;

const TabsTrigger = React.forwardRef<
    React.ElementRef<typeof TabsPrimitive.Trigger>,
    React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
    <TabsPrimitive.Trigger
        ref={ref}
        className={cn(
            'ds-seg-i font-jane transition-colors disabled:pointer-events-none disabled:opacity-50',
            className
        )}
        {...props}
    />
));
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

const TabsContent = React.forwardRef<
    React.ElementRef<typeof TabsPrimitive.Content>,
    React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
    <TabsPrimitive.Content
        ref={ref}
        className={cn(
            'mt-2 rounded-xl outline-none focus-visible:shadow-(--focus-ring)',
            className
        )}
        {...props}
    />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;

export { Tabs, TabsList, TabsTrigger, TabsContent };
