'use client';

import { Copy, Loader2, TriangleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';

import { deleteItemAction, setItemSoldAction } from '@/actions/panel-items';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { useRouter } from '@/i18n/navigation';
import { ORDER_TIME_ZONE } from '@/lib/order-number';
import { releaseParts, stateDateLabel } from '@/lib/panel-date';
import type { PanelItemState } from '@/lib/panel-items';
import { isReleased } from '@/lib/released';
import { cn } from '@/lib/utils';

/** Что колонка знает о вещи — часть `ItemState` сервиса. */
export interface AsideState {
    state: PanelItemState;
    reservedUntil: Date | null;
    favorites: number;
    carts: number;
    cartsSignedIn: number;
    people: number;
    createdAt: Date;
    /** Дата выхода (задача 36): в будущем — вещь отложена. */
    publishedAt: Date;
    activeCheckoutUntil: Date | null;
    soldByOrder: boolean;
    inOrders: boolean;
}

interface Props {
    itemId: string;
    title: string;
    info: AsideState;
    /** Полный адрес вещи на витрине: `https://…/ru/product/<slug>`. */
    storefrontUrl: string;
    /** Время запроса: вышла вещь или ещё ждёт — один ответ у сервера и браузера. */
    now: Date;
}

/**
 * Колонка правки (`b41`, `.fm-aside`): «Состояние», «Продажа вне сайта» и
 * опасная зона «Удалить вещь». Стекло с нишами-карточками внутри; на
 * узком экране — под формой.
 */
export function ItemAside({ itemId, title, info, storefrontUrl, now }: Props) {
    return (
        <aside className="glass flex flex-col gap-5 rounded-2xl p-6 max-md:p-5">
            <StateCard info={info} storefrontUrl={storefrontUrl} now={now} />
            <SoldCard itemId={itemId} info={info} />
            <DangerZone itemId={itemId} title={title} info={info} />
        </aside>
    );
}

const CARD =
    'rounded-lg border border-well-line bg-well px-5.5 py-5 shadow-[inset_0_1px_3px_var(--well-deep),inset_0_-1px_0_var(--well-lip)] max-sm:px-4.5';
const CARD_H =
    'mb-3.5 text-xs font-bold tracking-[0.12em] text-acc-text uppercase';
const ROW =
    'flex items-center justify-between gap-4 border-b border-well-line py-2.25 text-[13.5px] last:border-b-0';

/**
 * «Состояние» (`b41`). У отложенной вещи (задача 36, «390 · отложена до
 * даты выхода») статус — «Выйдет 12 окт, 10:00», строки «Опубликована»
 * нет, а под адресом — когда он откроется: адрес закреплён уже сейчас, и
 * его можно заранее вставить в подпись к публикации.
 */
function StateCard({
    info,
    storefrontUrl,
    now,
}: {
    info: AsideState;
    storefrontUrl: string;
    now: Date;
}) {
    const t = useTranslations('panel.form.state');
    const locale = useLocale();
    const release = isReleased(info, now)
        ? null
        : releaseParts(info.publishedAt, now, locale);

    const badge = {
        available: { text: t('available'), tone: 'ds-badge--ok' },
        reserved: { text: t('reserved'), tone: 'ds-badge--hold' },
        stale: { text: t('stale'), tone: 'ds-badge--hold' },
        sold: { text: t('sold'), tone: 'ds-badge--sold' },
    }[info.state];

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(storefrontUrl);
            toast.success(t('copied'), { description: t('copiedText') });
        } catch {
            toast.error(t('copyFailed'));
        }
    };

    const url = new URL(storefrontUrl);
    const slugAt = url.pathname.lastIndexOf('/') + 1;

    return (
        <section className={CARD} aria-labelledby="item-state-title">
            <h3 id="item-state-title" className={CARD_H}>
                {t('title')}
            </h3>
            <dl data-testid="item-state">
                <div className={ROW}>
                    <dt className="text-t-2">{t('status')}</dt>
                    <dd>
                        {release ? (
                            <span
                                data-testid="item-status"
                                className="num text-t-1"
                            >
                                {t('scheduled', release)}
                            </span>
                        ) : (
                            <span
                                data-testid="item-status"
                                className={cn('ds-badge', badge.tone)}
                            >
                                {badge.text}
                            </span>
                        )}
                    </dd>
                </div>
                {info.reservedUntil && info.state === 'reserved' && (
                    <div className={ROW}>
                        <dt className="text-t-2">{t('reservedUntil')}</dt>
                        <dd className="num text-t-1">
                            {stateDateLabel(info.reservedUntil, locale, true)}
                        </dd>
                    </div>
                )}
                <div className={ROW}>
                    <dt className="text-t-2">{t('favorites')}</dt>
                    <dd className="num text-t-1">{info.favorites}</dd>
                </div>
                <div className={ROW}>
                    <dt className="text-t-2">{t('carts')}</dt>
                    <dd className="num text-t-1">
                        {info.cartsSignedIn > 0
                            ? t('cartsSignedIn', {
                                  carts: info.carts,
                                  signedIn: info.cartsSignedIn,
                              })
                            : info.carts}
                    </dd>
                </div>
                <div className={ROW}>
                    <dt className="text-t-2">{t('added')}</dt>
                    <dd className="num text-t-1">
                        {stateDateLabel(info.createdAt, locale)}
                    </dd>
                </div>
                {!release && (
                    <div className={ROW}>
                        <dt className="text-t-2">{t('published')}</dt>
                        <dd
                            data-testid="item-published"
                            className="num text-t-1"
                        >
                            {stateDateLabel(info.publishedAt, locale, true)}
                        </dd>
                    </div>
                )}
            </dl>
            <p className="mt-3 text-xs leading-[1.55] text-t-3">
                {t('guestNote')}
            </p>

            <div className="mt-4.5 border-t border-well-line pt-4">
                <p className="text-[12.5px] text-t-2">{t('address')}</p>
                <p
                    data-testid="storefront-url"
                    className="mt-1.5 text-[13px] leading-[1.5] break-all text-t-3"
                >
                    {url.host}
                    {url.pathname.slice(0, slugAt)}
                    <b className="font-semibold text-t-1">
                        {url.pathname.slice(slugAt)}
                    </b>
                </p>
                <button
                    type="button"
                    onClick={copy}
                    className="ds-tlink mt-2.5 inline-flex items-center gap-1.5"
                >
                    <Copy aria-hidden="true" className="size-3.5" />
                    {t('copy')}
                </button>
                <p
                    data-testid="address-note"
                    className="mt-2 text-xs leading-[1.55] text-t-3 [&_b]:font-semibold [&_b]:text-t-1"
                >
                    {release
                        ? t.rich('opensNote', {
                              ...release,
                              b: chunks => <b>{chunks}</b>,
                          })
                        : t('addressNote')}
                </p>
            </div>
        </section>
    );
}

function SoldCard({ itemId, info }: { itemId: string; info: AsideState }) {
    const t = useTranslations('panel.form.sold');
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const sold = info.state === 'sold';
    const locked = sold && info.soldByOrder;

    const time = info.activeCheckoutUntil
        ? new Intl.DateTimeFormat('ru', {
              hour: '2-digit',
              minute: '2-digit',
              hourCycle: 'h23',
              timeZone: ORDER_TIME_ZONE,
          }).format(info.activeCheckoutUntil)
        : null;

    const toggle = (next: boolean) =>
        startTransition(async () => {
            const result = await setItemSoldAction(itemId, next);
            if (result.ok) {
                toast.success(next ? t('marked') : t('unmarked'));
                router.refresh();
                return;
            }
            toast.error(
                result.code === 'SOLD_BY_ORDER'
                    ? t('byOrder')
                    : result.code === 'PAID_MEANWHILE'
                      ? t('paidMeanwhile')
                      : result.code === 'CHECKOUT_STARTING'
                        ? t('checkoutStarting')
                        : result.code === 'NOT_FOUND'
                          ? t('notFound')
                          : result.code === 'FORBIDDEN'
                            ? t('forbidden')
                            : t('failed')
            );
            router.refresh();
        });

    return (
        <section className={CARD} aria-labelledby="item-sold-title">
            <h3 id="item-sold-title" className={CARD_H}>
                {t('title')}
            </h3>
            <label
                className={cn(
                    'ds-opt',
                    (locked || pending) && 'cursor-not-allowed'
                )}
            >
                <Checkbox
                    checked={sold}
                    disabled={locked || pending}
                    onCheckedChange={checked => toggle(checked === true)}
                    data-testid="sold-toggle"
                />
                <span>
                    <span className="ds-opt-t inline-flex items-center gap-2">
                        {t('label')}
                        {pending && (
                            <Loader2
                                aria-hidden="true"
                                className="size-3.5 animate-spin text-t-3"
                            />
                        )}
                    </span>
                    <span className="ds-opt-s block">
                        {locked ? t('byOrder') : t('text')}
                    </span>
                </span>
            </label>
            {time && !sold && (
                <p
                    data-testid="checkout-warning"
                    role="note"
                    className="mt-3 flex gap-2.5 rounded-lg border border-acc/34 bg-acc/12 px-3.5 py-3 text-[12.5px] leading-[1.55] text-t-2"
                >
                    <TriangleAlert
                        aria-hidden="true"
                        className="mt-0.5 size-4 flex-none text-acc-text"
                    />
                    <span>
                        {t.rich('warning', {
                            time,
                            b: chunks => (
                                <b className="font-semibold text-t-1">
                                    {chunks}
                                </b>
                            ),
                        })}
                    </span>
                </p>
            )}
        </section>
    );
}

function DangerZone({
    itemId,
    title,
    info,
}: {
    itemId: string;
    title: string;
    info: AsideState;
}) {
    const t = useTranslations('panel.form.danger');
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [pending, startTransition] = useTransition();
    const people = info.people;

    const remove = () =>
        startTransition(async () => {
            const result = await deleteItemAction(itemId);
            if (result.ok) {
                setOpen(false);
                toast.success(t('deleted'));
                router.replace('/panel');
                return;
            }
            setOpen(false);
            toast.error(
                result.code === 'IN_ORDER'
                    ? t('inOrder')
                    : result.code === 'NOT_FOUND'
                      ? t('notFound')
                      : result.code === 'FORBIDDEN'
                        ? t('forbidden')
                        : t('failed')
            );
            router.refresh();
        });

    return (
        <section
            aria-labelledby="item-danger-title"
            className="rounded-lg border border-dashed border-danger-line bg-danger-soft px-4.5 py-4"
        >
            <h3
                id="item-danger-title"
                className="text-[13px] font-semibold text-danger"
            >
                {t('title')}
            </h3>
            <p className="mt-1.5 text-[12.5px] leading-[1.55] text-t-2">
                {info.inOrders ? t('locked') : t('text', { people })}
            </p>
            <Dialog
                open={open}
                onOpenChange={next => !pending && setOpen(next)}
            >
                <Button
                    variant="danger"
                    disabled={info.inOrders}
                    onClick={() => setOpen(true)}
                    className="mt-3.5"
                    data-testid="delete-item"
                >
                    {t('button')}
                </Button>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t('confirmTitle')}</DialogTitle>
                        <DialogDescription>
                            {t('confirmText', { title })}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-3 max-sm:gap-2.5">
                        <Button
                            variant="outline"
                            disabled={pending}
                            onClick={() => setOpen(false)}
                        >
                            {t('cancel')}
                        </Button>
                        <Button
                            variant="danger"
                            disabled={pending}
                            onClick={remove}
                        >
                            {pending && (
                                <Loader2
                                    aria-hidden="true"
                                    className="animate-spin"
                                />
                            )}
                            {t('confirm')}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </section>
    );
}
