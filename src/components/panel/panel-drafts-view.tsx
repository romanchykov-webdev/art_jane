'use client';

import { Plus, Search, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { Button, buttonVariants } from '@/components/ui/button';
import { searchDrafts, type DraftCard as Draft } from '@/lib/panel-drafts';
import { cn } from '@/lib/utils';

import { DraftCard } from './draft-card';
import { PanelLink } from './leave-guard';

/** Сетка черновиков (`.dr-grid`): 4 колонки, на планшете 2, на телефоне 1. */
const GRID = 'grid grid-cols-1 gap-x-6 gap-y-7.5 sm:grid-cols-2 lg:grid-cols-4';

/**
 * Раздел «Черновики» (`b42`, `b43`): плоская сетка без категорий, новые
 * сверху, без сортировки. Липкая полоса — та же, что в «Вещах», но слева
 * не пилюли, а счёт, справа тот же поиск по названию (черновик без
 * названия не находится). Пусто — спокойная строка и «Добавить вещь»:
 * зовут туда, где начинается вещь.
 */
export function PanelDraftsView({ drafts }: { drafts: Draft[] }) {
    const t = useTranslations('panel.drafts');
    const [query, setQuery] = useState('');
    const hits = searchDrafts(drafts, query);

    return (
        <>
            {/* Полоса `.dr-bar` — в поле страницы и со скруглением, а не
                во всю ширину, как в «Вещах»: пилюль категорий здесь нет. */}
            <div className="sticky top-0 z-40 mx-auto mt-7.5 w-full max-w-screen-2xl px-4 md:px-8 lg:px-12">
                <div className="glass glass--film rounded-lg px-7 shadow-[inset_0_1px_0_var(--g-edge),0_8px_24px_-16px_rgba(69,42,8,0.45)] max-sm:px-4">
                    <div className="flex h-14 items-center justify-between gap-6 max-sm:gap-3.5">
                        <h1
                            data-testid="drafts-count"
                            className="inline-flex flex-none items-center gap-2.25 text-xs tracking-widest text-t-2 uppercase"
                        >
                            {t('title')}
                            <b className="num text-[13px] font-semibold text-t-1">
                                {drafts.length}
                            </b>
                        </h1>
                        {drafts.length > 0 && (
                            <SearchField query={query} onQuery={setQuery} />
                        )}
                    </div>
                </div>
            </div>

            <div className="mx-auto w-full max-w-screen-2xl px-4 pt-9 pb-22.5 md:px-8 lg:px-12">
                {drafts.length === 0 ? (
                    <EmptyBox>
                        <p className="max-w-[60ch] text-sm leading-[1.6] text-t-2">
                            {t.rich('empty', {
                                b: chunks => (
                                    <b className="font-semibold text-t-1">
                                        {chunks}
                                    </b>
                                ),
                            })}
                        </p>
                        <PanelLink
                            href="/panel/items/new"
                            className={buttonVariants({ variant: 'default' })}
                        >
                            <Plus
                                className="size-4"
                                strokeWidth={2.2}
                                aria-hidden="true"
                            />
                            {t('add')}
                        </PanelLink>
                    </EmptyBox>
                ) : hits.length === 0 ? (
                    <EmptyBox>
                        <p className="max-w-[48ch] text-sm leading-[1.6] text-t-2">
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
                ) : (
                    <div className={GRID}>
                        {hits.map(({ draft, range }) => (
                            <DraftCard
                                key={draft.id}
                                draft={draft}
                                highlight={range}
                            />
                        ))}
                    </div>
                )}
            </div>
        </>
    );
}

/**
 * Поиск в полосе — как в «Вещах»: за янтарной чертой, ниже 640 сжат в
 * значок и раскрывается по нажатию.
 */
function SearchField({
    query,
    onQuery,
}: {
    query: string;
    onQuery: (query: string) => void;
}) {
    const t = useTranslations('panel.drafts.search');
    const input = useRef<HTMLInputElement>(null);
    const [open, setOpen] = useState(false);
    const wide = open || query !== '';

    useEffect(() => {
        if (open) input.current?.focus();
    }, [open]);

    return (
        <div
            className={cn(
                'flex flex-none items-center border-l border-acc/34 pl-6 max-sm:pl-3.5 lg:w-63.25 lg:min-w-45',
                wide && 'max-sm:flex-1'
            )}
        >
            <button
                type="button"
                aria-label={t('label')}
                onClick={() => setOpen(true)}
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
                    onBlur={() => setOpen(false)}
                    aria-label={t('label')}
                    placeholder={t('label')}
                    className="niche h-9 w-full min-w-0 rounded-pill pr-8 pl-8.5 text-[13.5px] text-t-1 outline-none placeholder:text-t-3 focus:border-acc focus:shadow-(--focus-ring) sm:w-52 lg:w-full [&::-webkit-search-cancel-button]:appearance-none"
                />
                {query !== '' && (
                    <button
                        type="button"
                        aria-label={t('clear')}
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
