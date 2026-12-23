'use client';

import { Popover } from '@base-ui/react/popover';
import { Check, ChevronDown, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { cn } from '@/lib/utils';

export interface ChoiceOption {
    key: string;
    label: string;
    count: number;
    /** Заведена здесь, в базе её ещё нет. */
    fresh?: boolean;
}

interface Props {
    id: string;
    options: ChoiceOption[];
    /** Ключ выбранного; `null` — ничего. */
    value: string | null;
    onSelect: (key: string) => void;
    /** Новая строка: имя уже обрезано и непустое. */
    onAdd: (name: string) => void;
    addLabel: string;
    addPlaceholder: string;
    maxLength: number;
    invalid: boolean;
    describedBy: string;
}

/**
 * Список-выбор формы вещи (`b41`, `.fm-pop`): поле со стрелкой, под ним
 * плотная плашка — строки по 38 с числом вещей справа, выбранная
 * подкрашена и с галочкой; за чертой последняя строка «Добавить …». Она
 * превращается в поле: имя и «Добавить» — новая строка встаёт в список
 * выбранной. В базу она уйдёт с публикацией вещи (решение владельца
 * 23 декабря).
 *
 * Плашка плотная, не стеклянная: всплывает над полями, и список должен
 * читаться безошибочно.
 */
export function ChoiceList({
    id,
    options,
    value,
    onSelect,
    onAdd,
    addLabel,
    addPlaceholder,
    maxLength,
    invalid,
    describedBy,
}: Props) {
    const t = useTranslations('panel.form.fields');
    const [open, setOpen] = useState(false);
    const [adding, setAdding] = useState(false);
    const [draft, setDraft] = useState('');
    const current = options.find(o => o.key === value) ?? null;

    const close = () => {
        setOpen(false);
        setAdding(false);
        setDraft('');
    };

    const add = () => {
        const name = draft.trim().replace(/\s+/g, ' ');
        if (!name) return;
        onAdd(name);
        close();
    };

    return (
        <Popover.Root
            open={open}
            onOpenChange={next => (next ? setOpen(true) : close())}
        >
            <Popover.Trigger
                id={id}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                className={cn(
                    'ds-input cursor-pointer justify-between gap-3 text-left',
                    open && 'ds-input--focus'
                )}
            >
                <span className={cn('truncate', !current && 'text-t-3')}>
                    {current ? current.label : t('choose')}
                </span>
                <ChevronDown
                    aria-hidden="true"
                    className={cn(
                        'size-4 flex-none text-t-3 transition-transform duration-200',
                        open && 'rotate-180'
                    )}
                    strokeWidth={2}
                />
            </Popover.Trigger>
            <Popover.Portal>
                <Popover.Positioner
                    sideOffset={6}
                    align="start"
                    className="z-50"
                >
                    <Popover.Popup
                        data-testid={`${id}-list`}
                        className="flex max-h-[min(360px,var(--available-height))] w-(--anchor-width) min-w-60 origin-(--transform-origin) flex-col overflow-hidden rounded-lg border border-well-line bg-sub-base p-1.5 text-t-1 shadow-[0_16px_40px_-12px_rgba(69,42,8,0.38),0_2px_6px_rgba(69,42,8,0.12)] outline-none transition-[scale,opacity] duration-100 ease-out data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0"
                    >
                        {/* Строки листаются, «Добавить…» закреплена внизу, вне прокрутки. */}
                        <div
                            role="listbox"
                            aria-labelledby={id}
                            data-testid={`${id}-options`}
                            className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
                        >
                            {options.map(option => {
                                const on = option.key === value;
                                return (
                                    <button
                                        key={option.key}
                                        type="button"
                                        role="option"
                                        aria-selected={on}
                                        onClick={() => {
                                            onSelect(option.key);
                                            close();
                                        }}
                                        className={cn(
                                            'flex h-9.5 w-full items-center gap-2.5 rounded-md px-3 text-left text-sm outline-none hover:bg-well focus-visible:bg-well',
                                            on &&
                                                'bg-acc/14 font-semibold text-acc-text hover:bg-acc/18'
                                        )}
                                    >
                                        <span className="min-w-0 flex-1 truncate">
                                            {option.label}
                                        </span>
                                        {option.fresh ? (
                                            <span className="text-[11.5px] text-t-3">
                                                {t('newMark')}
                                            </span>
                                        ) : (
                                            <span className="num text-[11.5px] text-t-3">
                                                {option.count}
                                            </span>
                                        )}
                                        <Check
                                            aria-hidden="true"
                                            className={cn(
                                                'size-3.5 flex-none',
                                                !on && 'invisible'
                                            )}
                                            strokeWidth={2.4}
                                        />
                                    </button>
                                );
                            })}
                        </div>

                        <div className="mt-1.5 flex-none border-t border-well-line pt-1.5">
                            {adding ? (
                                <form
                                    className="flex items-center gap-2 p-1"
                                    onSubmit={e => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        add();
                                    }}
                                >
                                    <input
                                        autoFocus
                                        value={draft}
                                        maxLength={maxLength}
                                        onChange={e => setDraft(e.target.value)}
                                        aria-label={addPlaceholder}
                                        placeholder={addPlaceholder}
                                        className="ds-input h-9.5 text-sm"
                                    />
                                    <button
                                        type="submit"
                                        disabled={draft.trim() === ''}
                                        className="ds-btn ds-btn--primary h-9.5 px-4 text-[13px]"
                                    >
                                        {t('add')}
                                    </button>
                                </form>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => setAdding(true)}
                                    className="flex h-9.5 w-full items-center gap-2 rounded-md px-3 text-left text-sm font-semibold text-acc-text outline-none hover:bg-well focus-visible:bg-well"
                                >
                                    <Plus
                                        aria-hidden="true"
                                        className="size-4"
                                        strokeWidth={2.2}
                                    />
                                    {addLabel}
                                </button>
                            )}
                        </div>
                    </Popover.Popup>
                </Popover.Positioner>
            </Popover.Portal>
        </Popover.Root>
    );
}
