'use client';

import { useTranslations } from 'next-intl';

import { usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

import { PanelLink } from './leave-guard';

/**
 * Разделы панели в шапке (`b40`, `b43`): текстом, со счётчиком, янтарная
 * черта под активным. Активный — по адресу: «Вещи» — сетка, новая вещь и
 * правка; «Черновики» — раздел и черновик (задача 37). Переход при
 * несохранённой форме спрашивает «Уйти без сохранения?» (`PanelLink`).
 */
export function PanelNav({
    itemCount,
    draftCount,
}: {
    itemCount: number;
    draftCount: number;
}) {
    const t = useTranslations('panel.shell');
    const pathname = usePathname();
    const inDrafts = pathname.startsWith('/panel/drafts');

    const sections = [
        {
            key: 'items',
            href: '/panel',
            label: t('items'),
            count: itemCount,
            on: !inDrafts,
            call: false,
        },
        {
            key: 'drafts',
            href: '/panel/drafts',
            label: t('drafts'),
            count: draftCount,
            on: inDrafts,
            // Число черновиков — янтарной таблеткой, как на `b40`
            // (`.ad-sn--call`); ноль — обычным числом.
            call: draftCount > 0,
        },
    ];

    return (
        <nav
            aria-label={t('sections')}
            className="no-scrollbar ml-auto flex items-center gap-6.5 overflow-x-auto max-lg:ml-0 max-lg:w-full max-lg:gap-5"
        >
            {sections.map(section => (
                <PanelLink
                    key={section.key}
                    href={section.href}
                    aria-current={section.on ? 'page' : undefined}
                    data-testid={`panel-nav-${section.key}`}
                    className={cn(
                        'relative inline-flex flex-none items-center gap-1.75 px-px py-1.75 text-[12.5px] leading-[normal] tracking-[0.1em] uppercase transition-colors duration-150 outline-none focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-acc',
                        section.on
                            ? 'font-semibold text-t-1 after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-xs after:bg-acc'
                            : 'text-t-3 hover:text-t-2'
                    )}
                >
                    {section.label}
                    <span
                        className={cn(
                            'num text-[11px] font-normal',
                            section.call
                                ? 'inline-flex h-4.25 min-w-4.25 items-center justify-center rounded-pill border border-acc/34 bg-acc/18 px-1 text-[10.5px] font-bold text-acc-text'
                                : section.on
                                  ? 'text-acc-text'
                                  : 'text-t-3'
                        )}
                    >
                        {section.count}
                    </span>
                </PanelLink>
            ))}
        </nav>
    );
}
