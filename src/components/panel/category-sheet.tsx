'use client';

import { Loader2, Lock, Pencil, Plus, Trash2, Undo2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState, useTransition } from 'react';
import { toast } from 'sonner';

import { saveCategoriesAction } from '@/actions/panel-categories';
import { Button } from '@/components/ui/button';
import {
    Sheet,
    SheetContent,
    SheetHeader,
    SheetTitle,
    SheetTrigger,
} from '@/components/ui/sheet';
import { useRouter } from '@/i18n/navigation';
import {
    CATEGORY_NAME_LIMIT,
    checkCategoryChanges,
    type CategoryChanges,
    type CategoryErrors,
    type CurrentCategory,
} from '@/lib/panel-categories';
import { cn } from '@/lib/utils';

interface Props {
    /** Категории по алфавиту; `count` — все вещи, отложенные тоже. */
    categories: CurrentCategory[];
}

/** Строка шторки: нынешняя категория или новая, ещё не записанная. */
interface Row {
    key: string;
    /** `null` — новая. */
    id: string | null;
    /** Имя в базе; у новой — пустое. */
    was: string;
    name: string;
    count: number;
    /** Пустую отметили к удалению: применится с «Сохранить». */
    removed: boolean;
    /** Нажали замок у непустой — показать, почему удалить нельзя. */
    asked: boolean;
}

const NEW = 'new:';

function rowsOf(categories: CurrentCategory[]): Row[] {
    return categories.map(c => ({
        key: c.id,
        id: c.id,
        was: c.name,
        name: c.name,
        count: c.count,
        removed: false,
        asked: false,
    }));
}

function changesOf(rows: Row[]): CategoryChanges {
    return {
        renames: rows
            .filter(r => r.id && !r.removed && r.name.trim() !== r.was)
            .map(r => ({ id: r.id!, name: r.name.trim() })),
        deletes: rows.filter(r => r.id && r.removed).map(r => r.id!),
        creates: rows
            .filter(r => !r.id)
            .map(r => ({ key: r.key, name: r.name.trim() })),
    };
}

/**
 * «Править категории» (задача 36, п. 8, лист `b40`, «Правка категорий»):
 * пунктирная пилюля в конце ленты категорий открывает шторку.
 *
 * - Имя правится на месте; после правки под строкой «Было …» и можно ли
 *   её удалить (решение владельца 23 декабря: как на борде).
 * - Удалить можно только пустую: корзина отмечает строку, «Вернуть»
 *   снимает отметку. У непустой — замок; нажатый замок говорит, почему.
 * - «Название новой категории» и «Добавить» — новая строка в списке.
 * - «Сохранить» отправляет всё разом, сервер пишет одной транзакцией.
 *   Закрыть без «Сохранить» — правки отбрасываются.
 */
export function CategorySheet({ categories }: Props) {
    const t = useTranslations('panel.categories');
    const tItems = useTranslations('panel.items');
    const router = useRouter();
    const ids = useId();
    const [open, setOpen] = useState(false);
    const [rows, setRows] = useState<Row[]>(() => rowsOf(categories));
    const [draft, setDraft] = useState('');
    const [draftError, setDraftError] = useState(false);
    const [serverErrors, setServerErrors] = useState<CategoryErrors>({});
    const [notice, setNotice] = useState<string | null>(null);
    const [seq, setSeq] = useState(1);
    const [pending, startTransition] = useTransition();

    // Числа — из свежих данных: после отказа «успели положить вещь» сетка
    // перерисовывается, и строка этой категории сама встаёт под замок.
    const live = new Map(categories.map(c => [c.id, c.count]));
    const shown = rows.map(row => {
        const count = row.id ? (live.get(row.id) ?? row.count) : 0;
        return { ...row, count, removed: row.removed && count === 0 };
    });
    const changes = changesOf(shown);
    const errors = {
        ...checkCategoryChanges(categories, changes),
        ...serverErrors,
    };
    const visible = shown.filter(r => !r.removed).length;

    const reset = () => {
        setRows(rowsOf(categories));
        setDraft('');
        setDraftError(false);
        setServerErrors({});
        setNotice(null);
    };

    const update = (key: string, patch: Partial<Row>) => {
        setRows(prev =>
            prev.map(r => (r.key === key ? { ...r, ...patch } : r))
        );
        setServerErrors({});
        setNotice(null);
    };

    const add = () => {
        const name = draft.trim();
        if (name === '') {
            setDraftError(true);
            return;
        }
        setRows(prev => [
            ...prev,
            {
                key: `${NEW}${seq}`,
                id: null,
                was: '',
                name,
                count: 0,
                removed: false,
                asked: false,
            },
        ]);
        setSeq(n => n + 1);
        setDraft('');
        setDraftError(false);
        setServerErrors({});
        setNotice(null);
    };

    const save = () => {
        if (Object.keys(errors).length > 0) {
            const first = shown.find(r => errors[r.key]);
            if (first) document.getElementById(`${ids}-${first.key}`)?.focus();
            return;
        }
        const nothing =
            changes.renames.length === 0 &&
            changes.deletes.length === 0 &&
            changes.creates.length === 0;
        if (nothing) {
            setOpen(false);
            return;
        }
        startTransition(async () => {
            const result = await saveCategoriesAction(changes);
            if (result.ok) {
                toast.success(t('saved'));
                setOpen(false);
                router.refresh();
                return;
            }
            const message =
                result.code === 'NOT_EMPTY'
                    ? t('refusal.notEmpty', {
                          names: result.names.join('», «'),
                      })
                    : result.code === 'INVALID'
                      ? t('refusal.invalid')
                      : result.code === 'FORBIDDEN'
                        ? t('refusal.forbidden')
                        : t('refusal.internal');
            toast.error(message);
            setNotice(message);
            if (result.code === 'INVALID' && 'errors' in result) {
                setServerErrors(result.errors);
            }
            // Числа вещей могли измениться — пусть сетка под шторкой
            // покажет нынешние.
            if (result.code === 'NOT_EMPTY') router.refresh();
        });
    };

    return (
        <Sheet
            open={open}
            onOpenChange={next => {
                if (next) reset();
                setOpen(next);
            }}
        >
            <SheetTrigger asChild>
                <button
                    type="button"
                    data-testid="edit-categories"
                    className="inline-flex h-9.5 shrink-0 snap-start items-center gap-2 rounded-pill border border-dashed border-well-line px-4.5 font-jane text-xs tracking-[0.06em] text-t-3 uppercase outline-none transition-colors duration-150 hover:border-acc/45 hover:text-acc-text focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-acc"
                >
                    <Pencil
                        aria-hidden="true"
                        className="size-3.5 flex-none"
                        strokeWidth={2}
                    />
                    {tItems('editCategories')}
                </button>
            </SheetTrigger>
            <SheetContent className="flex flex-col gap-0 overflow-y-auto sm:max-w-140 max-sm:p-4.5">
                <SheetHeader className="flex-row items-center gap-3 space-y-0 border-b border-well-line pr-12 pb-4 text-left">
                    <SheetTitle className="font-jane text-[17px] font-normal tracking-[0.06em] text-t-1 uppercase">
                        {t('title')}
                    </SheetTitle>
                    <span
                        data-testid="categories-count"
                        className="niche num rounded-pill px-2.5 py-0.75 text-xs text-t-2 shadow-none"
                    >
                        {visible}
                    </span>
                </SheetHeader>

                <fieldset disabled={pending} className="min-w-0">
                    <ul
                        data-testid="category-rows"
                        className="flex flex-col gap-2.5 py-4.5"
                    >
                        {shown.map(row => (
                            <CategoryRow
                                key={row.key}
                                ids={ids}
                                row={row}
                                error={errors[row.key]}
                                onName={name => update(row.key, { name })}
                                onRemove={() =>
                                    row.id
                                        ? update(row.key, { removed: true })
                                        : setRows(prev =>
                                              prev.filter(
                                                  r => r.key !== row.key
                                              )
                                          )
                                }
                                onRestore={() =>
                                    update(row.key, { removed: false })
                                }
                                onAsk={() =>
                                    update(row.key, { asked: !row.asked })
                                }
                            />
                        ))}
                    </ul>

                    <div className="flex flex-wrap items-start gap-3 border-t border-well-line pt-4.5">
                        <div className="ds-field w-full min-w-0">
                            <label htmlFor={`${ids}-draft`} className="sr-only">
                                {t('newPlaceholder')}
                            </label>
                            <input
                                id={`${ids}-draft`}
                                value={draft}
                                maxLength={CATEGORY_NAME_LIMIT}
                                placeholder={t('newPlaceholder')}
                                onChange={e => {
                                    setDraft(e.target.value);
                                    setDraftError(false);
                                }}
                                onKeyDown={e => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        add();
                                    }
                                }}
                                aria-invalid={draftError || undefined}
                                aria-describedby={
                                    draftError ? `${ids}-draft-hint` : undefined
                                }
                                className="ds-input text-sm"
                            />
                            {draftError && (
                                <p id={`${ids}-draft-hint`} className="ds-hint">
                                    {t('errors.required')}
                                </p>
                            )}
                        </div>
                        <Button type="button" variant="outline" onClick={add}>
                            <Plus aria-hidden="true" strokeWidth={2.2} />
                            {t('add')}
                        </Button>
                        <Button
                            type="button"
                            onClick={save}
                            className="ml-auto"
                        >
                            {pending && (
                                <Loader2
                                    aria-hidden="true"
                                    className="animate-spin"
                                />
                            )}
                            {pending ? t('saving') : t('save')}
                        </Button>
                        {notice && (
                            <p
                                role="alert"
                                data-testid="categories-refusal"
                                className="w-full text-[13px] leading-[1.5] font-medium text-danger"
                            >
                                {notice}
                            </p>
                        )}
                    </div>
                </fieldset>

                <p className="mt-3.5 text-[12.5px] leading-[1.6] text-t-3 [&_b]:font-semibold [&_b]:text-t-2">
                    {t.rich('note', { b: chunks => <b>{chunks}</b> })}
                </p>
            </SheetContent>
        </Sheet>
    );
}

function CategoryRow({
    ids,
    row,
    error,
    onName,
    onRemove,
    onRestore,
    onAsk,
}: {
    ids: string;
    row: Row;
    error: string | undefined;
    onName: (name: string) => void;
    onRemove: () => void;
    onRestore: () => void;
    onAsk: () => void;
}) {
    const t = useTranslations('panel.categories');
    const field = `${ids}-${row.key}`;
    const hint = `${field}-hint`;
    const why = `${field}-why`;
    const renamed = row.id !== null && row.name.trim() !== row.was;
    const locked = row.count > 0;
    const b = (chunks: React.ReactNode) => <b>{chunks}</b>;

    // Пояснение под строкой (`.ct-why`): у отмеченной к удалению — что
    // будет; у переименованной — «Было …» и можно ли удалить; у непустой
    // по нажатию замка — почему удалить нельзя.
    let line: React.ReactNode = null;
    if (row.removed) {
        line = t('willDelete');
    } else if (renamed) {
        line = (
            <>
                {t.rich('was', { name: row.was, b })}{' '}
                {locked ? t('locked', { count: row.count }) : t('canDelete')}
            </>
        );
    } else if (locked && row.asked) {
        line = t('locked', { count: row.count });
    }

    return (
        <li
            data-testid="category-row"
            data-was={row.was || undefined}
            data-name={row.name}
            data-removed={row.removed || undefined}
            className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3"
        >
            <label htmlFor={field} className="sr-only">
                {t('nameLabel')}
            </label>
            <input
                id={field}
                value={row.name}
                maxLength={CATEGORY_NAME_LIMIT}
                disabled={row.removed}
                onChange={e => onName(e.target.value)}
                aria-invalid={error ? true : undefined}
                aria-describedby={
                    [error && hint, line && why].filter(Boolean).join(' ') ||
                    undefined
                }
                className={cn(
                    'ds-input text-[15px]',
                    row.removed && 'line-through'
                )}
            />
            <span className="num text-xs whitespace-nowrap text-t-3">
                {row.count > 0 ? t('count', { count: row.count }) : t('empty')}
            </span>
            {row.removed ? (
                <RoundButton label={t('restore')} onClick={onRestore}>
                    <Undo2 className="size-3.5" strokeWidth={1.9} />
                </RoundButton>
            ) : locked ? (
                <RoundButton
                    label={t('lockedLabel')}
                    onClick={onAsk}
                    aria-expanded={row.asked}
                    off
                >
                    <Lock className="size-3.25" strokeWidth={1.9} />
                </RoundButton>
            ) : (
                <RoundButton label={t('delete')} onClick={onRemove} danger>
                    <Trash2 className="size-3.5" strokeWidth={1.9} />
                </RoundButton>
            )}
            {error && (
                <p id={hint} className="ds-hint col-span-full -mt-1">
                    {t(`errors.${error as 'required'}`)}
                </p>
            )}
            {line && (
                <p
                    id={why}
                    data-testid="category-why"
                    className="col-span-full -mt-0.5 mb-0.5 text-xs leading-[1.5] text-t-3 [&_b]:font-semibold [&_b]:text-t-2"
                >
                    {line}
                </p>
            )}
        </li>
    );
}

/** Круглая кнопка строки (`.ct-rm`): 34, обводка; замок — пунктиром и тише. */
function RoundButton({
    label,
    onClick,
    off,
    danger,
    children,
    ...rest
}: {
    label: string;
    onClick: () => void;
    off?: boolean;
    danger?: boolean;
    children: React.ReactNode;
    'aria-expanded'?: boolean;
}) {
    return (
        <button
            type="button"
            aria-label={label}
            title={label}
            onClick={onClick}
            {...rest}
            className={cn(
                'inline-flex size-8.5 flex-none items-center justify-center rounded-pill border border-well-line bg-transparent text-t-3 outline-none focus-visible:shadow-(--focus-ring)',
                off && 'border-dashed opacity-55',
                danger &&
                    'hover:border-danger-line hover:bg-danger-soft hover:text-danger',
                !off && !danger && 'hover:text-t-1'
            )}
        >
            {children}
        </button>
    );
}
