'use client';

import { Plus, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetTitle,
} from '@/components/ui/sheet';
import { useMediaQuery } from '@/hooks/use-media-query';
import {
    checkSocialLink,
    SOCIAL_LINK_LIMIT,
    SOCIAL_NAMES,
    SOCIAL_NETWORKS,
    type SocialLinkRow,
    type SocialNetwork,
} from '@/lib/social-links';
import { cn } from '@/lib/utils';

interface Props {
    /** Префикс id полей формы: `${ids}-link-TIKTOK`. */
    ids: string;
    links: SocialLinkRow[];
    onChange: (links: SocialLinkRow[]) => void;
    h3: string;
    note: string;
}

/** Id поля ссылки — по нему форма ставит фокус на ошибку. */
export function linkFieldId(ids: string, network: SocialNetwork) {
    return `${ids}-link-${network}`;
}

/**
 * Шаг «Эта вещь в соцсетях» (задача 38, лист `b41`): строки «сеть +
 * ссылка + крестик», как «Соцсети» на `b57`. Ссылка проверяется сразу
 * (`checkSocialLink`) — ошибка под полем; запирает она только
 * «Опубликовать», это решает форма. Хвост «Поделиться» отрезается при
 * вставке и при уходе из поля, под полем — подпись об этом. В поле адрес
 * без `https://` (решение владельца 24 декабря).
 *
 * «Добавить ссылку» открывает выбор из сетей, которых у вещи ещё нет: на
 * телефоне — шторкой снизу, как на `b41`, с 640 — окном (решение
 * владельца 24 декабря). Новая строка встаёт последней — порядок на
 * странице вещи. Все четыре — кнопки нет, вместо неё подпись о порядке.
 */
export function SocialStep({ ids, links, onChange, h3, note }: Props) {
    const t = useTranslations('panel.form.links');
    const [picking, setPicking] = useState(false);
    /** Отрезанный хвост по строке — пока поле не тронули снова. */
    const [tails, setTails] = useState<Partial<Record<SocialNetwork, string>>>(
        {}
    );
    const focusNext = useRef<SocialNetwork | null>(null);

    useEffect(() => {
        const network = focusNext.current;
        if (!network) return;
        focusNext.current = null;
        document.getElementById(linkFieldId(ids, network))?.focus();
    }, [ids, links]);

    const added = new Set(links.map(link => link.network));
    const free = SOCIAL_NETWORKS.filter(network => !added.has(network));

    const setTail = (network: SocialNetwork, tail: string | null) =>
        setTails(prev => {
            const next = { ...prev };
            if (tail) next[network] = tail;
            else delete next[network];
            return next;
        });

    const setUrl = (network: SocialNetwork, url: string) =>
        onChange(
            links.map(link =>
                link.network === network ? { ...link, url } : link
            )
        );

    /**
     * Чистка вставленного или набранного: верная ссылка встаёт в поле без
     * хвоста и без `https://`; неверная — как есть, с ошибкой под полем.
     */
    const clean = (network: SocialNetwork, raw: string) => {
        const check = checkSocialLink(network, raw);
        if (!check.ok) {
            setUrl(network, raw.trim());
            return;
        }
        setUrl(network, check.display);
        if (check.removed) setTail(network, check.removed);
    };

    const remove = (network: SocialNetwork) => {
        setTail(network, null);
        onChange(links.filter(link => link.network !== network));
    };

    const add = (network: SocialNetwork) => {
        setPicking(false);
        focusNext.current = network;
        onChange([...links, { network, url: '' }]);
    };

    return (
        <section aria-labelledby={`${ids}-links-h`}>
            <h3 id={`${ids}-links-h`} className={cn(h3, 'mt-8.5')}>
                {t('title')}
            </h3>
            <p className={cn(note, '-mt-2 mb-4')}>
                {t.rich('lead', { b: chunks => <b>{chunks}</b> })}
            </p>

            {links.length > 0 && (
                <ul
                    className="mb-3.5 flex flex-col gap-3.5"
                    data-testid="links"
                >
                    {links.map(link => (
                        <LinkRow
                            key={link.network}
                            id={linkFieldId(ids, link.network)}
                            link={link}
                            tail={tails[link.network] ?? null}
                            note={note}
                            onInput={url => {
                                setTail(link.network, null);
                                setUrl(link.network, url);
                            }}
                            onClean={raw => clean(link.network, raw)}
                            onRemove={() => remove(link.network)}
                        />
                    ))}
                </ul>
            )}

            {links.length < SOCIAL_LINK_LIMIT ? (
                <>
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => setPicking(true)}
                        data-testid="add-link"
                    >
                        <Plus aria-hidden="true" strokeWidth={2.2} />
                        {t('add')}
                    </Button>
                    <p className={note}>
                        {t('order', {
                            networks: free
                                .map(network => SOCIAL_NAMES[network])
                                .join(', '),
                        })}
                    </p>
                </>
            ) : (
                <p className={cn(note, 'mt-0')} data-testid="links-all">
                    {t('all')}
                </p>
            )}

            <NetworkPicker
                open={picking}
                added={added}
                onOpenChange={setPicking}
                onPick={add}
            />
        </section>
    );
}

function LinkRow({
    id,
    link,
    tail,
    note,
    onInput,
    onClean,
    onRemove,
}: {
    id: string;
    link: SocialLinkRow;
    tail: string | null;
    note: string;
    onInput: (url: string) => void;
    onClean: (raw: string) => void;
    onRemove: () => void;
}) {
    const t = useTranslations('panel.form.links');
    const name = SOCIAL_NAMES[link.network];
    const check = checkSocialLink(link.network, link.url);
    const problem =
        !check.ok && check.problem !== 'empty' ? check.problem : null;
    const hintId = `${id}-hint`;
    const tailId = `${id}-tail`;

    return (
        <li
            data-testid="link-row"
            data-network={link.network}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2.5"
        >
            <div className="ds-field min-w-0">
                <label htmlFor={id} className="ds-label leading-5">
                    {name}
                </label>
                <input
                    id={id}
                    type="url"
                    inputMode="url"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={link.url}
                    onChange={e => onInput(e.target.value)}
                    onPaste={e => {
                        e.preventDefault();
                        onClean(e.clipboardData.getData('text'));
                    }}
                    onBlur={e => {
                        if (e.target.value.trim() !== '')
                            onClean(e.target.value);
                    }}
                    aria-invalid={problem ? true : undefined}
                    aria-describedby={
                        [problem && hintId, tail && tailId]
                            .filter(Boolean)
                            .join(' ') || undefined
                    }
                    className="ds-input truncate"
                />
                {problem && (
                    <p id={hintId} className="ds-hint" data-testid="link-error">
                        {problem === 'network'
                            ? t('errors.network', {
                                  network: name,
                                  example: t(`examples.${link.network}`),
                              })
                            : t('errors.channel')}
                    </p>
                )}
                {tail && !problem && (
                    <p
                        id={tailId}
                        aria-live="polite"
                        className={cn(note, 'mt-0')}
                        data-testid="link-tail"
                    >
                        {t.rich('tail', { tail, b: chunks => <b>{chunks}</b> })}
                    </p>
                )}
            </div>
            <button
                type="button"
                onClick={onRemove}
                aria-label={t('remove', { network: name })}
                className="mt-7 inline-flex size-10 items-center justify-center rounded-pill border border-well-line bg-transparent text-t-3 outline-none hover:text-t-1 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-acc"
            >
                <X aria-hidden="true" className="size-4" strokeWidth={1.9} />
            </button>
        </li>
    );
}

/**
 * Выбор сети (`b41`, «390 · выбор сети»): уже добавленная — бледной
 * строкой с «уже добавлена», остальные — кнопками. Закрыть, ничего не
 * добавляя, — затемнением (и Esc; с 640 ещё и крестиком окна).
 */
function NetworkPicker({
    open,
    added,
    onOpenChange,
    onPick,
}: {
    open: boolean;
    added: Set<SocialNetwork>;
    onOpenChange: (open: boolean) => void;
    onPick: (network: SocialNetwork) => void;
}) {
    const t = useTranslations('panel.form.links.picker');
    const wide = useMediaQuery('(min-width: 640px)');

    const title =
        'text-[11.5px] font-normal tracking-[0.1em] text-t-3 uppercase';
    const list = (
        <div className="flex flex-col gap-2" data-testid="network-picker">
            {SOCIAL_NETWORKS.map(network =>
                added.has(network) ? (
                    <div
                        key={network}
                        aria-disabled="true"
                        className="ds-opt cursor-default items-center px-3.5 py-2.75 opacity-50"
                    >
                        <span className="ds-opt-t flex-1">
                            {SOCIAL_NAMES[network]}
                        </span>
                        <span className="ds-opt-s m-0">{t('added')}</span>
                    </div>
                ) : (
                    <button
                        key={network}
                        type="button"
                        onClick={() => onPick(network)}
                        className="ds-opt w-full px-3.5 py-2.75 text-left outline-none focus-visible:shadow-(--focus-ring)"
                    >
                        <span className="ds-opt-t">
                            {SOCIAL_NAMES[network]}
                        </span>
                    </button>
                )
            )}
        </div>
    );
    const text = 'm-0 text-[13px] leading-[1.6] text-t-2';

    if (wide) {
        return (
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent>
                    <DialogTitle className={cn(title, 'pr-10')}>
                        {t('title')}
                    </DialogTitle>
                    {list}
                    <DialogDescription className={text}>
                        {t('note')}
                    </DialogDescription>
                </DialogContent>
            </Dialog>
        );
    }

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent
                side="bottom"
                hideClose
                className="flex flex-col gap-3.5 rounded-t-3xl px-4 pt-5 pb-[calc(22px+env(safe-area-inset-bottom,0px))]"
            >
                <SheetTitle className={title}>{t('title')}</SheetTitle>
                {list}
                <SheetDescription className={text}>
                    {t('note')}
                </SheetDescription>
            </SheetContent>
        </Sheet>
    );
}
