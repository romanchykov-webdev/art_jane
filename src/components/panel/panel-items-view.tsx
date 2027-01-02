'use client';

import { ChevronDown, Plus, Search, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { UnitsCounter } from '@/components/shared/shop/units-counter';
import { Button, buttonVariants } from '@/components/ui/button';
import {
    Sheet,
    SheetContent,
    SheetTitle,
    SheetTrigger,
} from '@/components/ui/sheet';
import { Link } from '@/i18n/navigation';
import {
    buildPanelView,
    filterCounts,
    itemState,
    PANEL_FILTERS,
    panelSummary,
    searchMatch,
    type PanelCategory,
    type PanelFilter,
    type PanelItem,
    type PanelPill,
    type PanelSection,
} from '@/lib/panel-items';
import { cn } from '@/lib/utils';

import { CategorySheet } from './category-sheet';
import { PanelCard } from './panel-card';

interface Props {
    categories: PanelCategory[];
    items: PanelItem[];
    /** Время сервера на момент запроса: состояние брони одно у сервера и браузера. */
    now: Date;
}

/** Сетка секции: 1 / 2 / 4, как на главной; ряды через 36 (`b40`). */
const GRID = 'grid grid-cols-1 gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-4';

/**
 * Раздел «Вещи» панели (листы `b40`, `b43`): заголовок с числами,
 * фильтр, липкая полоса с пилюлями и поиском, секции по категориям.
 * Всё по уже загруженному списку — без обращения к серверу.
 */
export function PanelItemsView({ categories, items, now }: Props) {
    const t = useTranslations('panel.items');
    const [filter, setFilter] = useState<PanelFilter>('all');
    const [query, setQuery] = useState('');
    const [expanded, setExpanded] = useState<ReadonlySet<string>>(
        () => new Set()
    );

    const summary = panelSummary(categories, items, now);
    // Шторке категорий — все вещи категории, отложенные тоже: удалить
    // можно только пустую.
    const sheetCategories = useMemo(() => {
        const counts = new Map<string, number>();
        for (const item of items) {
            counts.set(item.categoryId, (counts.get(item.categoryId) ?? 0) + 1);
        }
        return categories.map(c => ({ ...c, count: counts.get(c.id) ?? 0 }));
    }, [categories, items]);
    const counts = useMemo(() => filterCounts(items, now), [items, now]);
    const view = useMemo(
        () =>
            buildPanelView({
                categories,
                items,
                filter,
                query,
                expanded,
                now,
            }),
        [categories, items, filter, query, expanded, now]
    );

    const toggle = (id: string) =>
        setExpanded(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });

    return (
        <>
            <div className="mx-auto w-full max-w-screen-2xl px-4 pb-5.5 md:px-8 lg:px-12">
                <div className="mt-7.5 flex items-end justify-between gap-6 max-lg:flex-col max-lg:items-start">
                    <div>
                        <h1 className="font-jane text-[22px] tracking-[0.08em] text-t-1 uppercase sm:text-[26px] lg:text-[32px]">
                            {t('title')}
                        </h1>
                        <p
                            data-testid="panel-summary"
                            className="mt-2.25 text-[13.5px] leading-[1.6] text-t-2"
                        >
                            {t('summaryTotal', {
                                items: summary.items,
                                categories: summary.categories,
                            })}{' '}
                            {t.rich('summaryState', {
                                available: summary.available,
                                reserved: summary.reserved,
                                sold: summary.sold,
                                scheduled: summary.scheduled,
                                b: chunks => (
                                    <b className="num font-semibold text-t-1">
                                        {chunks}
                                    </b>
                                ),
                            })}
                        </p>
                    </div>
                    <AddItemLink variant="default" />
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-4">
                    <FilterSegments
                        value={filter}
                        counts={counts}
                        onChange={setFilter}
                    />
                    <FilterSheet
                        value={filter}
                        counts={counts}
                        onChange={setFilter}
                    />
                    <p className="max-w-[42ch] text-xs leading-[1.55] text-t-3 md:text-[12.5px]">
                        {t('filter.hint')}
                    </p>
                </div>
            </div>

            <div className="glass glass--film sticky top-0 z-40 w-full rounded-none border-x-0 shadow-[inset_0_1px_0_var(--g-edge),0_8px_24px_-16px_rgba(69,42,8,0.45)]">
                <div className="mx-auto max-w-screen-2xl px-4 md:px-8 lg:px-12">
                    <StickyBar
                        pills={view.pills}
                        query={query}
                        onQuery={setQuery}
                        editCategories={
                            <CategorySheet categories={sheetCategories} />
                        }
                    />
                </div>
            </div>

            <div className="mx-auto w-full max-w-screen-2xl px-4 pb-22.5 md:px-8 lg:px-12">
                {view.nothingFound ? (
                    <div className="mt-14">
                        <EmptyBox>
                            <p className="max-w-[44ch] text-sm leading-[1.6] text-t-2">
                                {t('search.nothing', { query: query.trim() })}
                            </p>
                            <Button
                                variant="outline"
                                onClick={() => setQuery('')}
                                className="px-8"
                            >
                                {t('search.reset')}
                            </Button>
                        </EmptyBox>
                    </div>
                ) : view.sections.length === 0 ? (
                    <div className="mt-14">
                        <EmptyBox>
                            <p className="text-sm text-t-2">
                                {t('noneForFilter')}
                            </p>
                        </EmptyBox>
                    </div>
                ) : (
                    view.sections.map(section => (
                        <CategoryBlock
                            key={section.category.id}
                            section={section}
                            query={query}
                            now={now}
                            onToggle={() => toggle(section.category.id)}
                        />
                    ))
                )}
            </div>
        </>
    );
}

interface FilterProps {
    value: PanelFilter;
    counts: Record<PanelFilter, number>;
    onChange: (filter: PanelFilter) => void;
}

/** Сегменты в нише (`.ad-filter`) — с 768; уже — кнопка со шторкой. */
function FilterSegments({ value, counts, onChange }: FilterProps) {
    const t = useTranslations('panel.items.filter');
    return (
        <div
            role="group"
            aria-label={t('label')}
            className="niche inline-flex gap-1 rounded-pill p-1 max-md:hidden"
        >
            {PANEL_FILTERS.map(filter => {
                const on = filter === value;
                return (
                    <button
                        key={filter}
                        type="button"
                        aria-pressed={on}
                        onClick={() => onChange(filter)}
                        className={cn(
                            'inline-flex h-8.5 items-center gap-1.75 rounded-pill px-3.75 text-[11.5px] tracking-[0.08em] uppercase outline-none',
                            'transition-[color,background-color,box-shadow] duration-150',
                            'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-acc',
                            on
                                ? 'raised border-0 font-semibold'
                                : 'text-t-2 hover:text-t-1'
                        )}
                    >
                        {t(filter)}
                        <span className="num text-[11px] opacity-70">
                            {counts[filter]}
                        </span>
                    </button>
                );
            })}
        </div>
    );
}

/**
 * Фильтр на узком экране (`b43`): одна кнопка показывает выбранное, выбор
 * — в шторке снизу. Шторка плотная, не стеклянная: всплывает над
 * содержимым, и список должен читаться безошибочно. Строки по 46 — палец.
 */
function FilterSheet({ value, counts, onChange }: FilterProps) {
    const t = useTranslations('panel.items.filter');
    const [open, setOpen] = useState(false);

    return (
        <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
                <button
                    type="button"
                    aria-label={t('open', {
                        filter: t(value),
                        count: counts[value],
                    })}
                    className="niche inline-flex h-10 items-center gap-2.25 rounded-pill px-4 text-[13px] tracking-[0.04em] text-t-1 outline-none focus-visible:shadow-(--focus-ring) md:hidden"
                >
                    {t(value)}
                    <span className="num text-[11px] text-t-3">
                        {counts[value]}
                    </span>
                    <ChevronDown className="size-4" strokeWidth={2.1} />
                </button>
            </SheetTrigger>
            <SheetContent
                side="bottom"
                hideClose
                className="rounded-t-[22px] border-x-0 border-b-0 border-well-line bg-sub-base px-3.5 pt-2.5 pb-[calc(20px+env(safe-area-inset-bottom,0px))] shadow-[0_-18px_40px_-14px_rgba(69,42,8,0.45)] [backdrop-filter:none] md:hidden"
            >
                <div
                    aria-hidden="true"
                    className="mx-auto mb-3.5 h-1 w-9.5 rounded-pill bg-well-line"
                />
                <SheetTitle className="mb-3 text-xs font-bold tracking-[0.12em] text-acc-text uppercase">
                    {t('sheetTitle')}
                </SheetTitle>
                <div className="flex flex-col gap-1.5">
                    {PANEL_FILTERS.map(filter => {
                        const on = filter === value;
                        return (
                            <button
                                key={filter}
                                type="button"
                                aria-pressed={on}
                                onClick={() => {
                                    onChange(filter);
                                    setOpen(false);
                                }}
                                className={cn(
                                    'inline-flex h-11.5 w-full items-center justify-between rounded-lg px-4 text-[11.5px] tracking-[0.08em] uppercase outline-none focus-visible:shadow-(--focus-ring)',
                                    on
                                        ? 'raised border-0 font-semibold'
                                        : 'text-t-2'
                                )}
                            >
                                {t(filter)}
                                <span className="num text-[11px] opacity-70">
                                    {counts[filter]}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </SheetContent>
        </Sheet>
    );
}

/**
 * Липкая полоса (`.ad-bar`): формула главной без изменений — пилюли
 * категорий со счётчиками и прыжком к секции, справа поиск за янтарной
 * чертой, там, где на сайте вход и корзина. Пилюли листаются вбок, поиск
 * стоит на месте. Ниже 640 поиск сжат в значок и раскрывается поверх
 * ленты пилюль.
 */
function StickyBar({
    pills,
    query,
    onQuery,
    editCategories,
}: {
    pills: PanelPill[];
    query: string;
    onQuery: (query: string) => void;
    /** Пунктирная пилюля «Править категории» — в конце ленты (`b40`). */
    editCategories: React.ReactNode;
}) {
    const t = useTranslations('panel.items');
    const input = useRef<HTMLInputElement>(null);
    const [searchOpen, setSearchOpen] = useState(false);
    const active = useActiveSection(pills);
    // На телефоне поле раскрыто, пока его открыли или в нём что-то есть.
    const wide = searchOpen || query !== '';

    useEffect(() => {
        if (searchOpen) input.current?.focus();
    }, [searchOpen]);

    return (
        <div className="flex h-14 items-center gap-6 max-sm:gap-3.5">
            <nav
                aria-label={t('categories')}
                className={cn(
                    'no-scrollbar flex min-w-0 flex-1 snap-x snap-proximity items-center gap-7 self-stretch overflow-x-auto whitespace-nowrap',
                    wide && 'max-sm:hidden'
                )}
            >
                {pills.map(pill => {
                    const on = !pill.off && active === pill.slug;
                    return (
                        <a
                            key={pill.id}
                            href={pill.off ? undefined : `#${pill.slug}`}
                            role="link"
                            aria-disabled={pill.off || undefined}
                            aria-current={on ? 'location' : undefined}
                            tabIndex={pill.off ? -1 : undefined}
                            className={cn(
                                'relative inline-flex h-9.5 shrink-0 snap-start items-center rounded-pill border px-4.5 font-jane text-xs tracking-widest uppercase outline-none',
                                'transition-[color,background-color,border-color,box-shadow,transform,opacity] duration-150 ease-out',
                                'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-acc',
                                pill.off && 'pointer-events-none opacity-40',
                                on
                                    ? 'raised -translate-y-px font-semibold duration-250'
                                    : 'border-well-line bg-transparent text-t-2 hover:bg-well hover:text-t-1 hover:shadow-[inset_0_1px_3px_var(--well-deep),inset_0_-1px_0_var(--well-lip)]'
                            )}
                        >
                            {pill.name}
                            <UnitsCounter
                                units={pill.count}
                                inverted={on}
                                className={cn(
                                    '-top-1 right-0',
                                    pill.off &&
                                        'border border-well-line bg-well text-t-3 shadow-none'
                                )}
                            />
                        </a>
                    );
                })}
                {editCategories}
            </nav>

            <div
                className={cn(
                    'flex flex-none items-center border-l border-acc/34 pl-6 max-sm:pl-3.5 lg:w-63.25 lg:min-w-45',
                    wide && 'max-sm:flex-1'
                )}
            >
                <button
                    type="button"
                    aria-label={t('search.label')}
                    onClick={() => setSearchOpen(true)}
                    className={cn(
                        'niche inline-flex size-9 items-center justify-center rounded-pill text-t-3 outline-none focus-visible:shadow-(--focus-ring) sm:hidden',
                        wide && 'hidden'
                    )}
                >
                    <Search className="size-3.5" strokeWidth={2} />
                </button>
                <label
                    className={cn(
                        'relative inline-flex w-full items-center',
                        !wide && 'max-sm:hidden'
                    )}
                >
                    <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 size-3.5 text-t-3"
                        strokeWidth={2}
                    />
                    <input
                        ref={input}
                        type="search"
                        value={query}
                        onChange={e => onQuery(e.target.value)}
                        onBlur={() => setSearchOpen(false)}
                        aria-label={t('search.label')}
                        placeholder={t('search.label')}
                        className="niche h-9 w-full min-w-0 rounded-pill pr-8 pl-8.5 text-[13.5px] text-t-1 outline-none placeholder:text-t-3 focus:border-acc focus:shadow-(--focus-ring) sm:w-52 lg:w-full [&::-webkit-search-cancel-button]:appearance-none"
                    />
                    {query !== '' && (
                        <button
                            type="button"
                            aria-label={t('search.clear')}
                            onMouseDown={e => e.preventDefault()}
                            onClick={() => {
                                onQuery('');
                                input.current?.focus();
                            }}
                            className="absolute right-1.25 inline-flex size-6.5 items-center justify-center rounded-pill text-t-3 hover:bg-well hover:text-t-1"
                        >
                            <X className="size-3.5" strokeWidth={2} />
                        </button>
                    )}
                </label>
            </div>
        </div>
    );
}

/**
 * Какая секция сейчас под полосой — та же линия, что на главной
 * (`sticky-nav.tsx`): активна последняя секция, чей верх её миновал; в
 * самом верху — первая видимая.
 */
function useActiveSection(pills: PanelPill[]): string | null {
    const [active, setActive] = useState<string | null>(null);
    const slugs = pills.filter(p => !p.off).map(p => p.slug);
    const key = slugs.join('|');

    useEffect(() => {
        const list = key ? key.split('|') : [];
        if (list.length === 0) return;
        const onScroll = () => {
            const line = window.scrollY + 106;
            let current: string | null = null;
            for (const slug of list) {
                const el = document.getElementById(slug);
                if (
                    el &&
                    el.getBoundingClientRect().top + window.scrollY <= line
                ) {
                    current = slug;
                }
            }
            setActive(current ?? list[0]);
        };
        window.addEventListener('scroll', onScroll, { passive: true });
        onScroll();
        return () => window.removeEventListener('scroll', onScroll);
    }, [key]);

    return active;
}

function CategoryBlock({
    section,
    query,
    now,
    onToggle,
}: {
    section: PanelSection;
    query: string;
    now: Date;
    onToggle: () => void;
}) {
    const t = useTranslations('panel.items.section');
    const headingId = useId();
    const { category, kind, shown, total } = section;

    const units =
        kind === 'empty'
            ? t('empty')
            : kind === 'search'
              ? t('allFound', { total })
              : t('shown', { shown: shown.length, total });

    return (
        <section
            id={category.slug}
            aria-labelledby={headingId}
            className="scroll-mt-23 pt-14"
        >
            <div className="mb-5.5 flex flex-wrap items-baseline gap-3.5">
                <h2
                    id={headingId}
                    className="font-jane text-[19px] tracking-[0.06em] text-t-1 uppercase lg:text-[22px]"
                >
                    {category.name}
                </h2>
                <span className="niche num rounded-pill px-2.5 py-0.75 text-xs text-t-2 shadow-none">
                    {units}
                </span>
            </div>

            {kind === 'empty' ? (
                <EmptyBox>
                    <p className="max-w-[44ch] text-sm leading-[1.6] text-t-2">
                        {t('emptyText')}
                    </p>
                    <AddItemLink variant="outline" />
                </EmptyBox>
            ) : (
                <div className={GRID}>
                    {shown.map(item => (
                        <PanelCard
                            key={item.id}
                            item={item}
                            state={itemState(item, now)}
                            categoryName={category.name}
                            highlight={
                                searchMatch(item.title, item.slug, query).range
                            }
                            now={now}
                        />
                    ))}
                </div>
            )}

            {section.canExpand && (
                <div className="mt-7.5 flex justify-center">
                    {/* Как «Показать все» на главной (`category-section`):
                        шрифт текста, уголок поворачивается. */}
                    <Button
                        variant="outline"
                        onClick={onToggle}
                        aria-expanded={kind === 'expanded'}
                        className="px-8"
                    >
                        {kind === 'expanded'
                            ? t('collapse')
                            : t('showAll', { count: total })}
                        <ChevronDown
                            className={cn(
                                'transition-transform duration-300',
                                kind === 'expanded' && 'rotate-180'
                            )}
                        />
                    </Button>
                </div>
            )}
        </section>
    );
}

/**
 * «Добавить вещь» (`b40`): основная — в заголовке раздела, обводкой — в
 * пустой секции. Плавающей кнопки нет. Ссылка, а не кнопка: ведёт на
 * страницу новой вещи. Шрифт — Inter кнопки: класс `jane` на листе
 * перебит `.ds-btn`.
 */
function AddItemLink({ variant }: { variant: 'default' | 'outline' }) {
    const t = useTranslations('panel.items');
    return (
        <Link
            href="/panel/items/new"
            className={cn(
                buttonVariants({ variant }),
                // Отступы 20, как на `b40` (у `.ds-btn` — 22).
                'px-5',
                variant === 'outline' && 'hover:text-t-1'
            )}
        >
            <Plus className="size-4" strokeWidth={2.2} aria-hidden="true" />
            {t('add')}
        </Link>
    );
}

/** Пустое место (`.ad-empty`): пунктир по нише. */
function EmptyBox({ children }: { children: React.ReactNode }) {
    return (
        <div className="flex flex-col items-center justify-center gap-3.5 rounded-2xl border border-dashed border-well-line bg-well px-8 py-14 text-center">
            {children}
        </div>
    );
}
