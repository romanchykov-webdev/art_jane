'use client';

import { Check, Loader2 } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import {
    Fragment,
    useEffect,
    useId,
    useRef,
    useState,
    useTransition,
} from 'react';
import { toast } from 'sonner';

import { publishDraftAction, saveDraftAction } from '@/actions/panel-drafts';
import {
    publishItemAction,
    requestPhotoUpload,
    saveItemAction,
} from '@/actions/panel-items';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { useRouter } from '@/i18n/navigation';
import { compressPhoto, photoProblem } from '@/lib/compress-photo';
import { refusalKey } from '@/lib/item-refusal';
import { parseEuros } from '@/lib/euro-price';
import { PHOTO_BUCKET, type PhotoSide } from '@/lib/item-photos';
import { ORDER_TIME_ZONE } from '@/lib/order-number';
import { releaseParts } from '@/lib/panel-date';
import {
    ITEM_LIMITS,
    missingFields,
    READINESS,
    rebaseFormValues,
    releaseProblem,
    type ItemErrorCode,
    type ItemErrors,
    type ItemField,
    type ItemFormValues,
    type ReadinessKey,
} from '@/lib/panel-item-form';
import { romeWallToUtc, utcToRomeWall } from '@/lib/rome-time';
import {
    spinGate,
    spinHoldsPage,
    type SpinLock,
    type SpinNode,
} from '@/lib/spin-node';
import {
    firstLinkProblem,
    SOCIAL_NAMES,
    type LinkProblem,
    type SocialNetwork,
} from '@/lib/social-links';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';

import { useLeaveGuard } from '../leave-guard';
import { ChoiceList, type ChoiceOption } from './choice-list';
import { PhotoSlot } from './photo-slot';
import { linkFieldId, SocialStep } from './social-step';
import { SpinStep } from './spin-step';
import { useSpin } from './use-spin';

export interface FormOptions {
    categories: { id: string; name: string; count: number }[];
    sizes: { size: string; count: number }[];
}

/**
 * `new` — новая вещь, `edit` — правка опубликованной, `draft` — черновик
 * (задача 37): у новой и черновика рядом с «Опубликовать» — «Сохранить
 * черновиком», у правки её нет.
 */
type Mode = 'new' | 'edit' | 'draft';

interface Props {
    mode: Mode;
    itemId: string;
    initial: ItemFormValues;
    options: FormOptions;
    /**
     * Правка уже вышедшей вещи: «Отложить» с будущей датой уберёт её с
     * витрины — под полем об этом строка (задача 36).
     */
    released?: boolean;
    /**
     * Вес съёмки 360°, что уже лежит у вещи или черновика, — для строки
     * «Съёмка на месте: …, … МБ» (задача 39). `null` — не знаем.
     */
    spinBytes?: number | null;
}

const NEW_KEY = 'new:';

/**
 * Форма вещи (задача 35, лист `b41`): три раздела — фотографии, основное,
 * описание, — в подвале кнопка и список готовности (решение владельца
 * 23 декабря: как на листе, а не справа). Кнопка заперта, пока в списке
 * есть пустое; экшен всё равно проверяет заново.
 *
 * Фото уходят в хранилище сразу при выборе: сжатие в браузере, одноразовая
 * ссылка от экшена, загрузка из браузера мимо сервера. В форме остаётся
 * путь файла; на витрину он попадёт с «Опубликовать» / «Сохранить».
 *
 * **Черновик** (задача 37, `b41`, `b42`): «Сохранить черновиком» работает
 * при любой заполненности — проверяется только введённое (цена); у
 * черновика «Опубликовать» сначала спрашивает «Опубликовать вещь?».
 * Несохранённое в форме — переход по ссылкам панели и закрытие вкладки
 * спрашивают «Уйти без сохранения?» (`leave-guard.tsx`).
 *
 * **Съёмка 360°** (задача 39, `b41`): узел живёт в `useSpin`; в значения
 * формы попадает только загруженная целиком. Пока идут сжатие или
 * загрузка, заперты обе кнопки; начатая и не догруженная запирает только
 * «Опубликовать» (у правки — «Сохранить»), со строкой у кнопок. Уход со
 * страницы, пока узел в работе, спрашивает «Уйти без сохранения?».
 */
export function ItemForm({
    mode,
    itemId: issuedId,
    initial,
    options,
    released = false,
    spinBytes = null,
}: Props) {
    // id — на всю жизнь формы. Страница новой вещи заводит его на сервере,
    // а перерисовка страницы (`router.refresh()` после слияния гостевых
    // данных, `GuestSyncBridge`) приносит новый: фото уже лежат в папке
    // первого, и публикация с новым получала `BAD_PHOTO`.
    const [itemId] = useState(issuedId);
    const t = useTranslations('panel.form');
    const locale = useLocale();
    const router = useRouter();
    const ids = useId();
    const [values, setValues] = useState<ItemFormValues>(initial);
    const [errors, setErrors] = useState<ItemErrors>({});
    const [previews, setPreviews] = useState<Record<PhotoSide, string | null>>({
        front: initial.front,
        back: initial.back,
    });
    const [uploading, setUploading] = useState<Record<PhotoSide, boolean>>({
        front: false,
        back: false,
    });
    // Новая категория и свой размер черновика (задача 37) — строками
    // списка, как только что заведённые: в списках магазина их ещё нет.
    const [freshCategories, setFreshCategories] = useState<string[]>(() =>
        initial.category?.kind === 'new' ? [initial.category.name] : []
    );
    const [freshSizes, setFreshSizes] = useState<string[]>(() =>
        initial.size !== '' &&
        !options.sizes.some(option => option.size === initial.size)
            ? [initial.size]
            : []
    );
    const [pending, startTransition] = useTransition();
    /** Что сейчас сохранено: отличие от него — несохранённое. */
    const [saved, setSaved] = useState<ItemFormValues>(initial);
    const spin = useSpin({
        itemId,
        value: values.spin,
        bytes: spinBytes,
        onPlaced: next => set('spin', next),
    });
    const gate = spinGate(spin.node);
    const release = useLeaveGuard(
        !sameValues(values, saved) || spinHoldsPage(spin.node)
    );
    /** Окно «Опубликовать вещь?» у черновика (`b42`). */
    const [confirming, setConfirming] = useState(false);
    const drafts = mode !== 'edit';
    /** Отказ последнего действия — строкой в подвале, не только тостом. */
    const [notice, setNotice] = useState<string | null>(null);
    const blobs = useRef<string[]>([]);
    // Часы для «дата уже прошла»: идут при каждой правке поля, а не при
    // каждой отрисовке — отрисовка обязана быть чистой.
    const [clock, setClock] = useState(() => Date.now());

    // Свежее с сервера (доводка задачи 38). После «Сохранить» страница
    // перерисовывается и приносит то, что теперь в базе. Раньше форма
    // пересобиралась целиком (`key` страницы) и теряла выбранное после
    // тоста: новое фото оставалось в хранилище без хозяина, следующее
    // «Сохранить» уходило со старым. Теперь свежее ложится только на
    // поля, которые не меняли с последнего сохранения.
    const [served, setServed] = useState(initial);
    if (served !== initial) {
        setServed(initial);
        const next = rebaseFormValues(values, saved, initial);
        // Новая категория и свой размер заведены — теперь они в списках.
        if (next.category?.kind === 'new') {
            const name = next.category.name.toLocaleLowerCase('ru');
            const known = options.categories.find(
                c => c.name.toLocaleLowerCase('ru') === name
            );
            if (known) next.category = { kind: 'existing', id: known.id };
        }
        setFreshCategories(prev =>
            prev.filter(
                name =>
                    !options.categories.some(
                        c =>
                            c.name.toLocaleLowerCase('ru') ===
                            name.toLocaleLowerCase('ru')
                    )
            )
        );
        setFreshSizes(prev =>
            prev.filter(size => !options.sizes.some(o => o.size === size))
        );
        // Превью меняется, только если пришло другое фото: путь только что
        // загруженного и его адрес в базе — один файл, `blob:` остаётся.
        setPreviews(prev => {
            const preview = (side: PhotoSide) => {
                const was = values[side];
                const now = next[side];
                if (now === was) return prev[side];
                if (was && now?.endsWith(`/${was}`)) return prev[side];
                return now;
            };
            return { front: preview('front'), back: preview('back') };
        });
        setValues(next);
        setSaved(initial);
    }

    // Превью `blob:` живут, пока открыта форма.
    useEffect(() => {
        const list = blobs.current;
        return () => list.forEach(url => URL.revokeObjectURL(url));
    }, []);

    const set = <K extends keyof ItemFormValues>(
        key: K,
        value: ItemFormValues[K]
    ) => {
        setValues(prev => ({ ...prev, [key]: value }));
        setErrors(prev => ({ ...prev, [key]: undefined }));
        setNotice(null);
        setClock(Date.now());
    };

    const missing = missingFields(values);
    // Неверная ссылка запирает только «Опубликовать» (задача 38, `b41`):
    // черновиком вещь сохраняется в любом виде.
    const linkProblem = firstLinkProblem(values.links);
    const busy = pending || uploading.front || uploading.back;
    /** «Опубликовать» / «Сохранить» заперта узлом съёмки. */
    const spinLocked = gate.publish !== null;
    const releaseIssue = releaseProblem(values, new Date(clock));
    const releaseAt =
        values.publish === 'later' ? romeWallToUtc(values.releaseAt) : null;

    /**
     * «Отложить до даты»: пустое поле получает завтрашние 10:00 по Риму —
     * поле оживает уже с датой, которую остаётся поправить.
     */
    const choosePublish = (publish: ItemFormValues['publish']) => {
        set('publish', publish);
        if (publish === 'later' && values.releaseAt.trim() === '') {
            const tomorrow = utcToRomeWall(new Date(Date.now() + 86_400_000));
            set('releaseAt', `${tomorrow.slice(0, 11)}10:00`);
        }
        setErrors(prev => {
            const next = { ...prev };
            delete next.releaseAt;
            return next;
        });
    };

    const upload = async (side: PhotoSide, file: File) => {
        const problem = photoProblem(file);
        if (problem) {
            const text =
                problem === 'heic'
                    ? t('photo.heic', { name: file.name })
                    : t('photo.notImage');
            toast.error(text);
            setNotice(text);
            return;
        }
        setUploading(prev => ({ ...prev, [side]: true }));
        try {
            const blob = await compressPhoto(file);
            const ticket = await requestPhotoUpload(itemId, side);
            if (!ticket.ok) throw new Error(ticket.code);
            const { error } = await supabase.storage
                .from(PHOTO_BUCKET)
                .uploadToSignedUrl(ticket.path, ticket.token, blob, {
                    contentType: 'image/webp',
                });
            if (error) throw error;
            const url = URL.createObjectURL(blob);
            blobs.current.push(url);
            setPreviews(prev => ({ ...prev, [side]: url }));
            set(side, ticket.path);
        } catch (error) {
            console.error('[PANEL_PHOTO]', error);
            toast.error(t('photo.failed'));
            setNotice(t('photo.failed'));
        } finally {
            setUploading(prev => ({ ...prev, [side]: false }));
        }
    };

    const categoryOptions: ChoiceOption[] = [
        ...options.categories.map(c => ({
            key: c.id,
            label: c.name,
            count: c.count,
        })),
        ...freshCategories.map(name => ({
            key: NEW_KEY + name,
            label: name,
            count: 0,
            fresh: true,
        })),
    ];
    const categoryKey =
        values.category === null
            ? null
            : values.category.kind === 'existing'
              ? values.category.id
              : NEW_KEY + values.category.name;

    const addCategory = (name: string) => {
        const known = options.categories.find(
            c => c.name.toLocaleLowerCase('ru') === name.toLocaleLowerCase('ru')
        );
        if (known) {
            set('category', { kind: 'existing', id: known.id });
            return;
        }
        const fresh =
            freshCategories.find(
                n => n.toLocaleLowerCase('ru') === name.toLocaleLowerCase('ru')
            ) ?? name;
        if (fresh === name) setFreshCategories(prev => [...prev, name]);
        set('category', { kind: 'new', name: fresh });
    };

    const sizeOptions: ChoiceOption[] = [
        ...options.sizes.map(s => ({
            key: s.size,
            label: s.size,
            count: s.count,
        })),
        ...freshSizes.map(size => ({
            key: size,
            label: size,
            count: 0,
            fresh: true,
        })),
    ];

    const addSize = (name: string) => {
        const known = sizeOptions.find(
            s => s.key.toLocaleLowerCase('ru') === name.toLocaleLowerCase('ru')
        );
        if (known) {
            set('size', known.key);
            return;
        }
        setFreshSizes(prev => [...prev, name]);
        set('size', name);
    };

    const price = parseEuros(values.price);
    const priceError: ItemErrorCode | undefined =
        errors.price ??
        (values.price.trim() !== '' && !price.ok && price.reason !== 'empty'
            ? price.reason
            : undefined);

    /** Кнопка заперта или дата выхода не годится — дальше не идём. */
    const canPublish = () => {
        if (missing.length > 0 || busy || linkProblem || spinLocked) {
            return false;
        }
        const issue = releaseProblem(values, new Date());
        if (issue) {
            setClock(Date.now());
            setErrors(prev => ({ ...prev, releaseAt: issue }));
            return false;
        }
        return true;
    };

    const submit = () => {
        if (!canPublish()) return;
        // Черновик — сначала окно «Опубликовать вещь?» (`b42`): шаг
        // необратимый, карточка уйдёт из «Черновиков» в «Вещи».
        if (mode === 'draft') {
            setConfirming(true);
            return;
        }
        publish();
    };

    const publish = () => {
        setNotice(null);
        startTransition(async () => {
            const result =
                mode === 'new'
                    ? await publishItemAction(itemId, values)
                    : mode === 'draft'
                      ? await publishDraftAction(itemId, values)
                      : await saveItemAction(itemId, values);
            setConfirming(false);

            if (result.ok) {
                setSaved(values);
                release();
                if (mode !== 'edit') {
                    const at =
                        values.publish === 'later'
                            ? romeWallToUtc(values.releaseAt)
                            : null;
                    if (at) {
                        toast.success(t('toast.scheduled'), {
                            description: t(
                                'toast.scheduledText',
                                releaseParts(at, new Date(), locale)
                            ),
                        });
                    } else {
                        toast.success(t('toast.published'), {
                            description: t('toast.publishedText'),
                        });
                    }
                    router.replace(`/panel/items/${itemId}`);
                } else {
                    toast.success(t('toast.saved'), {
                        description: t('toast.savedText'),
                    });
                    router.refresh();
                }
                return;
            }
            refuse(result);
        });
    };

    /**
     * «Сохранить черновиком» (п. 5): при любой заполненности. Проверяется
     * только введённое — неверная цена держит и черновик (сценарий 6).
     * Из новой вещи — переход на адрес черновика; черновик — сохраняется
     * на месте.
     */
    const saveDraft = () => {
        if (busy || gate.save) return;
        if (priceError) {
            setErrors(prev => ({ ...prev, price: priceError }));
            focusFirstError(ids, { price: priceError });
            return;
        }
        setNotice(null);
        startTransition(async () => {
            const result = await saveDraftAction(
                itemId,
                values,
                mode === 'new' ? 'new' : 'draft'
            );
            if (result.ok) {
                setSaved(values);
                release();
                toast.success(t('toast.draftSaved'), {
                    description: t('toast.draftSavedText'),
                });
                if (mode === 'new') router.replace(`/panel/drafts/${itemId}`);
                else router.refresh();
                return;
            }
            refuse(result);
        });
    };

    /**
     * Каждый отказ — тостом и строкой под кнопкой; у неверных полей — ещё
     * и подсказкой у поля. «Идёт оплата» называет время, до которого
     * покупатель её завершает (по Риму).
     */
    const refuse = (result: Refused) => {
        const message =
            result.code === 'PAYING'
                ? result.until
                    ? t('refusal.paying', {
                          time: romeClock(new Date(result.until)),
                      })
                    : t('refusal.payingNoTime')
                : t(refusalKey(result.code) as Parameters<Translate>[0]);
        toast.error(message);
        setNotice(message);
        if (result.code === 'INVALID' && 'errors' in result) {
            setErrors(result.errors ?? {});
            focusFirstError(ids, result.errors ?? {}, values.links);
        }
    };

    const field = (name: ItemField) => `${ids}-${name}`;
    const hint = (name: ItemField) => `${ids}-${name}-hint`;
    const note = (name: ItemField) => `${ids}-${name}-note`;
    const errorText = (code: ItemErrorCode | undefined) =>
        code ? t(`errors.${code}`) : null;

    return (
        <form
            noValidate
            data-item-id={itemId}
            onSubmit={e => {
                e.preventDefault();
                submit();
            }}
            className="glass rounded-2xl p-7.5 max-md:p-5"
        >
            <fieldset disabled={pending} className="min-w-0">
                <h3 className={H3}>{t('steps.photos')}</h3>
                <div className="mb-5 grid grid-cols-2 gap-4.5 max-sm:grid-cols-1">
                    {(['front', 'back'] as const).map(side => (
                        <PhotoSlot
                            key={side}
                            side={side}
                            preview={previews[side]}
                            uploading={uploading[side]}
                            invalid={Boolean(errors[side])}
                            onFile={file => upload(side, file)}
                        />
                    ))}
                </div>
                <p className={NOTE}>{t('photo.note')}</p>

                <h3 className={cn(H3, 'mt-8.5')}>{t('steps.main')}</h3>
                <div className="mb-5 grid gap-5">
                    <Field
                        id={field('title')}
                        label={t('fields.title')}
                        error={errorText(errors.title)}
                        hintId={hint('title')}
                    >
                        <input
                            id={field('title')}
                            value={values.title}
                            maxLength={ITEM_LIMITS.title}
                            onChange={e => set('title', e.target.value)}
                            aria-invalid={errors.title ? true : undefined}
                            aria-describedby={
                                errors.title ? hint('title') : undefined
                            }
                            className="ds-input"
                        />
                    </Field>
                </div>
                <div className="mb-5 grid grid-cols-2 gap-5 max-md:grid-cols-1">
                    <Field
                        id={field('category')}
                        label={t('fields.category')}
                        error={errorText(errors.category)}
                        hintId={hint('category')}
                        note={t('fields.categoryNote')}
                        noteId={note('category')}
                    >
                        <ChoiceList
                            id={field('category')}
                            options={categoryOptions}
                            value={categoryKey}
                            onSelect={key =>
                                set(
                                    'category',
                                    key.startsWith(NEW_KEY)
                                        ? {
                                              kind: 'new',
                                              name: key.slice(NEW_KEY.length),
                                          }
                                        : { kind: 'existing', id: key }
                                )
                            }
                            onAdd={addCategory}
                            addLabel={t('fields.categoryAdd')}
                            addPlaceholder={t('fields.categoryNew')}
                            maxLength={ITEM_LIMITS.category}
                            invalid={Boolean(errors.category)}
                            describedBy={
                                errors.category
                                    ? `${hint('category')} ${note('category')}`
                                    : note('category')
                            }
                        />
                    </Field>
                    <Field
                        id={field('size')}
                        label={t('fields.size')}
                        error={errorText(errors.size)}
                        hintId={hint('size')}
                        note={t('fields.sizeNote')}
                        noteId={note('size')}
                    >
                        <ChoiceList
                            id={field('size')}
                            options={sizeOptions}
                            value={values.size === '' ? null : values.size}
                            onSelect={key => set('size', key)}
                            onAdd={addSize}
                            addLabel={t('fields.sizeAdd')}
                            addPlaceholder={t('fields.sizeNew')}
                            maxLength={ITEM_LIMITS.size}
                            invalid={Boolean(errors.size)}
                            describedBy={
                                errors.size
                                    ? `${hint('size')} ${note('size')}`
                                    : note('size')
                            }
                        />
                    </Field>
                    <Field
                        id={field('price')}
                        label={t('fields.price')}
                        error={errorText(priceError)}
                        hintId={hint('price')}
                        note={
                            price.ok
                                ? t.rich('fields.priceNote', {
                                      cents: String(price.cents),
                                      b: chunks => (
                                          <b
                                              data-testid="price-cents"
                                              className="num"
                                          >
                                              {chunks}
                                          </b>
                                      ),
                                  })
                                : t('fields.priceNoteEmpty')
                        }
                        noteId={note('price')}
                        live
                    >
                        <div className="relative">
                            <input
                                id={field('price')}
                                inputMode="decimal"
                                autoComplete="off"
                                value={values.price}
                                onChange={e => set('price', e.target.value)}
                                aria-invalid={priceError ? true : undefined}
                                aria-describedby={
                                    priceError
                                        ? `${hint('price')} ${note('price')}`
                                        : note('price')
                                }
                                className="ds-input num pr-9"
                            />
                            <span
                                aria-hidden="true"
                                className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-t-3"
                            >
                                €
                            </span>
                        </div>
                    </Field>
                    <Field
                        id={field('materials')}
                        label={t('fields.materials')}
                        error={errorText(errors.materials)}
                        hintId={hint('materials')}
                        note={t('fields.optional')}
                        noteId={note('materials')}
                    >
                        <input
                            id={field('materials')}
                            value={values.materials}
                            maxLength={ITEM_LIMITS.materials}
                            onChange={e => set('materials', e.target.value)}
                            aria-invalid={errors.materials ? true : undefined}
                            aria-describedby={note('materials')}
                            className="ds-input"
                        />
                    </Field>
                </div>

                <h3 className={cn(H3, 'mt-8.5')}>{t('steps.description')}</h3>
                <Field
                    id={field('description')}
                    label={t('fields.description')}
                    error={errorText(errors.description)}
                    hintId={hint('description')}
                    srLabel
                >
                    <textarea
                        id={field('description')}
                        value={values.description}
                        maxLength={ITEM_LIMITS.description}
                        rows={6}
                        onChange={e => set('description', e.target.value)}
                        aria-invalid={errors.description ? true : undefined}
                        aria-describedby={
                            errors.description ? hint('description') : undefined
                        }
                        className="ds-input ds-input--area resize-y"
                    />
                </Field>

                <SpinStep
                    node={spin.node}
                    error={spin.error}
                    h3={H3}
                    onChoose={spin.choose}
                    onUpload={spin.upload}
                    onRetry={spin.retry}
                    onRemove={spin.remove}
                />

                <SocialStep
                    ids={ids}
                    links={values.links}
                    onChange={links => set('links', links)}
                    h3={H3}
                    note={NOTE}
                />

                <Publication
                    ids={ids}
                    publish={values.publish}
                    releaseAt={values.releaseAt}
                    error={errorText(
                        errors.releaseAt ?? releaseIssue ?? undefined
                    )}
                    hides={
                        mode === 'edit' &&
                        released &&
                        releaseAt &&
                        !releaseIssue
                            ? releaseParts(releaseAt, new Date(clock), locale)
                            : null
                    }
                    min={utcToRomeWall(new Date(clock))}
                    onPublish={choosePublish}
                    onReleaseAt={value => set('releaseAt', value)}
                />

                <div className="mt-7.5 flex flex-wrap items-center gap-3 border-t border-well-line pt-5.5">
                    <Button
                        type="submit"
                        disabled={
                            missing.length > 0 ||
                            busy ||
                            releaseIssue !== null ||
                            linkProblem !== null ||
                            spinLocked
                        }
                        className="max-sm:w-full"
                    >
                        {pending && (
                            <Loader2
                                aria-hidden="true"
                                className="animate-spin"
                            />
                        )}
                        {pending
                            ? t('pending')
                            : mode === 'edit'
                              ? t('save')
                              : t('publish')}
                    </Button>
                    {drafts && (
                        <Button
                            type="button"
                            variant="outline"
                            disabled={busy || gate.save}
                            onClick={saveDraft}
                            data-testid="save-draft"
                            className="max-sm:w-full"
                        >
                            {t('saveDraft')}
                        </Button>
                    )}
                    {notice && (
                        <p
                            role="alert"
                            data-testid="form-refusal"
                            className="w-full text-[13px] leading-[1.5] font-medium text-danger"
                        >
                            {notice}
                        </p>
                    )}
                    <Readiness
                        missing={missing}
                        mode={mode}
                        linkProblem={linkProblem}
                        spin={spin.node}
                        spinLock={gate.publish}
                    />
                </div>
            </fieldset>
            {mode === 'draft' && (
                <PublishDraftDialog
                    open={confirming}
                    pending={pending}
                    values={values}
                    category={
                        categoryOptions.find(o => o.key === categoryKey)
                            ?.label ?? ''
                    }
                    withSpin={values.spin !== null}
                    releaseAt={releaseAt}
                    onOpenChange={open => !pending && setConfirming(open)}
                    onConfirm={publish}
                />
            )}
        </form>
    );
}

/** Поля формы совпадают — сохранять нечего. */
function sameValues(a: ItemFormValues, b: ItemFormValues): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * «Опубликовать вещь?» (`b42`, `.dr-confirm`): публикация черновика —
 * переход, и шаг стоит показать словами. При «Отложить до даты» вместо
 * «встанет сверху» — когда вещь выйдет (текст утверждён владельцем
 * 23 декабря). Со съёмкой 360° последняя строка — «Фотографии и съёмка
 * останутся…» (`b42`, задача 39), без неё — только фотографии.
 */
function PublishDraftDialog({
    open,
    pending,
    values,
    category,
    withSpin,
    releaseAt,
    onOpenChange,
    onConfirm,
}: {
    open: boolean;
    pending: boolean;
    values: ItemFormValues;
    category: string;
    withSpin: boolean;
    releaseAt: Date | null;
    onOpenChange: (open: boolean) => void;
    onConfirm: () => void;
}) {
    const t = useTranslations('panel.form.publishDraft');
    const format = useFormatter();
    const locale = useLocale();
    const price = parseEuros(values.price);
    const lines = [
        t('toItems', { category }),
        releaseAt
            ? t('later', releaseParts(releaseAt, new Date(), locale))
            : t('top'),
        t('leaves'),
        withSpin ? t('photosSpin') : t('photos'),
    ];

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent data-testid="publish-draft-dialog">
                <DialogHeader>
                    <DialogTitle>{t('title')}</DialogTitle>
                    <DialogDescription>
                        {t('lead', {
                            title: values.title.trim(),
                            category,
                            price: price.ok
                                ? format.number(price.cents / 100, {
                                      style: 'currency',
                                      currency: 'EUR',
                                      minimumFractionDigits: 0,
                                      maximumFractionDigits: 2,
                                  })
                                : '',
                        })}
                    </DialogDescription>
                </DialogHeader>
                <ul className="flex flex-col gap-2.25">
                    {lines.map(line => (
                        <li
                            key={line}
                            className="flex items-start gap-2.5 text-[13px] leading-[1.55] text-t-2"
                        >
                            <Check
                                aria-hidden="true"
                                className="mt-0.5 size-3.5 flex-none text-ok"
                                strokeWidth={2.6}
                            />
                            <span>{line}</span>
                        </li>
                    ))}
                </ul>
                <div className="mt-1.5 flex flex-wrap gap-2.5">
                    <Button
                        disabled={pending}
                        onClick={onConfirm}
                        data-testid="publish-draft-confirm"
                        className="max-sm:w-full"
                    >
                        {pending && (
                            <Loader2
                                aria-hidden="true"
                                className="animate-spin"
                            />
                        )}
                        {t('confirm')}
                    </Button>
                    <Button
                        variant="outline"
                        disabled={pending}
                        onClick={() => onOpenChange(false)}
                        className="max-sm:w-full"
                    >
                        {t('cancel')}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}

const H3 =
    'mb-5 border-b border-well-line pb-2 text-base leading-[normal] font-medium text-t-1';
const NOTE =
    'mt-1.75 text-[12.5px] leading-[1.5] text-t-3 [&_b]:font-semibold [&_b]:text-acc-text';

function Field({
    id,
    label,
    error,
    hintId,
    note,
    noteId,
    live,
    srLabel,
    children,
}: {
    id: string;
    label: string;
    error: string | null;
    hintId: string;
    note?: React.ReactNode;
    noteId?: string;
    live?: boolean;
    srLabel?: boolean;
    children: React.ReactNode;
}) {
    return (
        <div className="ds-field min-w-0">
            <label
                htmlFor={id}
                className={cn('ds-label', srLabel && 'sr-only')}
            >
                {label}
            </label>
            {children}
            {error && (
                <p id={hintId} className="ds-hint">
                    {error}
                </p>
            )}
            {note && (
                <p
                    id={noteId}
                    aria-live={live ? 'polite' : undefined}
                    className={cn(NOTE, 'mt-0')}
                >
                    {note}
                </p>
            )}
        </div>
    );
}

/**
 * Список готовности в подвале (`.fm-check`, `.fm-miss`): строка «Не
 * хватает…» и шесть строк в две колонки, ниже 1024 — в одну.
 */
function Readiness({
    missing,
    mode,
    linkProblem,
    spin,
    spinLock,
}: {
    missing: ReadinessKey[];
    mode: Mode;
    /** Первая неверная ссылка (задача 38) — строка вместо «Всё на месте». */
    linkProblem: { network: SocialNetwork; problem: LinkProblem } | null;
    /** Узел съёмки 360° (задача 39): строка списка и строка у кнопок. */
    spin: SpinNode;
    spinLock: SpinLock | null;
}) {
    // У новой вещи и черновика рядом — «Сохранить черновиком» (`b41`):
    // строка напоминает, что черновиком сохранится и неполная.
    const drafts = mode !== 'edit';
    const t = useTranslations('panel.form');
    const b = (chunks: React.ReactNode) => (
        <b className="font-semibold text-acc-text">{chunks}</b>
    );
    // Строка `b41` у кнопок: «Ссылка в строке TikTok — на канал…». У правки
    // черновика нет — без «черновиком сохранится и так».
    const linkLine = linkProblem && (
        <p
            data-testid="links-lock"
            aria-live="polite"
            className="mt-3 w-full text-[12.5px] leading-[1.5] text-t-3"
        >
            {t.rich(
                `links.${drafts ? 'lockDraft' : 'lock'}.${linkProblem.problem}`,
                { network: SOCIAL_NAMES[linkProblem.network], b }
            )}
        </p>
    );

    // Строка у кнопок, пока узел съёмки запирает «Опубликовать» (`b41`,
    // «Кнопка публикации под замком»; решения владельца 24 декабря).
    const spinLine = spinLock && (
        <p
            data-testid="spin-lock"
            aria-live="polite"
            className="mt-3 w-full text-[12.5px] leading-[1.5] text-t-3 [&_b]:font-semibold [&_b]:text-acc-text"
        >
            {spinLockText(t, spin, spinLock, drafts, b)}
        </p>
    );

    return (
        <>
            {spinLine}
            {missing.length === 0 && (linkLine || spinLine) ? (
                linkLine
            ) : (
                <p
                    data-testid="readiness-summary"
                    aria-live="polite"
                    className={cn(
                        'mt-3 w-full text-[12.5px] leading-[1.5]',
                        missing.length === 0 ? 'text-ok' : 'text-t-3'
                    )}
                >
                    {missing.length === 0
                        ? drafts
                            ? t('ready')
                            : t('readyEdit')
                        : missing.length === 1
                          ? t.rich(drafts ? 'missingOneDraft' : 'missingOne', {
                                item: t(`missingGenitive.${missing[0]}`),
                                b,
                            })
                          : t.rich(
                                drafts ? 'missingManyDraft' : 'missingMany',
                                {
                                    items: missing
                                        .map(key => t(`missingList.${key}`))
                                        .join(', '),
                                    b,
                                }
                            )}
                </p>
            )}
            {missing.length > 0 && linkLine}
            <ul
                data-testid="readiness"
                className="mt-1.5 grid w-full grid-cols-2 gap-x-8 max-lg:grid-cols-1"
            >
                {READINESS.map(key => {
                    const done = !missing.includes(key);
                    const row = (
                        <li
                            key={key}
                            data-done={done}
                            className="flex items-center justify-between gap-3 border-b border-well-line py-2.25 text-[13.5px] text-t-2"
                        >
                            <span>{t(`readiness.${key}`)}</span>
                            {done ? (
                                <span className="inline-flex items-center text-ok">
                                    <Check
                                        aria-hidden="true"
                                        className="size-4"
                                        strokeWidth={2.4}
                                    />
                                    <span className="sr-only">
                                        {t('readiness.done')}
                                    </span>
                                </span>
                            ) : (
                                <span className="text-[13.5px] font-medium text-acc-text">
                                    {key === 'front' || key === 'back'
                                        ? t('readiness.noPhoto')
                                        : t('readiness.empty')}
                                </span>
                            )}
                        </li>
                    );
                    // «Съёмка 360°» — между «Названием» и «Категорией и
                    // размером», как на `b41`.
                    return key === 'title' ? (
                        <Fragment key={key}>
                            {row}
                            <SpinRow node={spin} />
                        </Fragment>
                    ) : (
                        row
                    );
                })}
                {drafts && (
                    <li
                        data-testid="readiness-draft"
                        className="flex items-center justify-between gap-3 border-b border-well-line py-2.25 text-[13.5px] text-t-2"
                    >
                        <span>{t('readiness.draft')}</span>
                        <span className="text-[13.5px] font-medium text-ok">
                            {t('readiness.draftAny')}
                        </span>
                    </li>
                )}
            </ul>
        </>
    );
}

/** Строка «Съёмка 360°» списка готовности (`b41`, `.fm-line`). */
function SpinRow({ node }: { node: SpinNode }) {
    const t = useTranslations('panel.form.readiness');
    const value =
        node.kind === 'placed' ? (
            <span className="text-[13.5px] font-medium text-t-1 tabular-nums">
                {t('spinFrames', { count: node.frames })}
            </span>
        ) : node.kind === 'off' ? (
            <span className="text-[13.5px] font-medium text-t-3">
                {t('spinOff')}
            </span>
        ) : (
            <span className="text-[13.5px] font-medium text-acc-text">
                {node.kind === 'selected'
                    ? t('spinSelected')
                    : node.kind === 'failed'
                      ? t('spinFailed')
                      : t('spinBusy')}
            </span>
        );
    return (
        <li
            data-testid="readiness-spin"
            data-state={node.kind}
            className="flex items-center justify-between gap-3 border-b border-well-line py-2.25 text-[13.5px] text-t-2"
        >
            <span>{t('spin')}</span>
            {value}
        </li>
    );
}

function spinLockText(
    t: Translate,
    node: SpinNode,
    lock: SpinLock,
    drafts: boolean,
    b: (chunks: React.ReactNode) => React.ReactNode
): React.ReactNode {
    switch (lock) {
        case 'compressing':
        case 'uploading': {
            const { done, total } =
                node.kind === lock ? node : { done: 0, total: 0 };
            return t.rich(`spin.lock.${lock}`, { done, total, b });
        }
        case 'failed':
            return t(drafts ? 'spin.lock.failedDraft' : 'spin.lock.failed');
        case 'selected':
            return t(drafts ? 'spin.lock.selectedDraft' : 'spin.lock.selected');
    }
}

function focusFirstError(
    prefix: string,
    errors: ItemErrors,
    links: ItemFormValues['links'] = []
) {
    const order: ItemField[] = [
        'front',
        'back',
        'title',
        'category',
        'size',
        'price',
        'materials',
        'description',
        'releaseAt',
    ];
    const first = order.find(name => errors[name]);
    if (first) {
        document.getElementById(`${prefix}-${first}`)?.focus();
        return;
    }
    const link = errors.links?.findIndex(error => error !== null) ?? -1;
    if (link >= 0 && links[link]) {
        document
            .getElementById(linkFieldId(prefix, links[link].network))
            ?.focus();
    }
}

type Translate = ReturnType<typeof useTranslations<'panel.form'>>;

/** Отказ любого экшена формы: вещь, правка, черновик. */
type Refused = Extract<
    | Awaited<ReturnType<typeof publishItemAction>>
    | Awaited<ReturnType<typeof saveItemAction>>
    | Awaited<ReturnType<typeof saveDraftAction>>
    | Awaited<ReturnType<typeof publishDraftAction>>,
    { ok: false }
>;

/** «14:38» по Риму — срок оплаты в отказе «идёт оплата». */
function romeClock(date: Date): string {
    return new Intl.DateTimeFormat('ru', {
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: ORDER_TIME_ZONE,
    }).format(date);
}

/**
 * Шаг «6. Публикация» (`b41`): «Опубликовать сразу» и «Отложить до
 * даты», поле даты и времени выхода оживает при «отложить». Время — римское при любом поясе
 * браузера: значение поля читается как время Рима (`rome-time.ts`).
 * Пункта «Оставить черновиком» нет (решение владельца 23 декабря,
 * задача 37): это дубль кнопки «Сохранить черновиком» в подвале.
 */
function Publication({
    ids,
    publish,
    releaseAt,
    error,
    hides,
    min,
    onPublish,
    onReleaseAt,
}: {
    ids: string;
    publish: ItemFormValues['publish'];
    releaseAt: string;
    error: string | null;
    /** Вышедшая вещь уйдёт с витрины до этой даты — строка под полем. */
    hides: { day: string; time: string } | null;
    min: string;
    onPublish: (publish: ItemFormValues['publish']) => void;
    onReleaseAt: (value: string) => void;
}) {
    const t = useTranslations('panel.form');
    const later = publish === 'later';
    const field = `${ids}-releaseAt`;
    const hint = `${ids}-releaseAt-hint`;
    const note = `${ids}-releaseAt-note`;

    return (
        <>
            <h3 className={cn(H3, 'mt-8.5')}>{t('steps.publish')}</h3>
            <div
                role="radiogroup"
                aria-label={t('publication.legend')}
                className="flex flex-col gap-2.5"
            >
                {(['now', 'later'] as const).map(value => {
                    const on = publish === value;
                    return (
                        <label key={value} className="ds-opt">
                            <input
                                type="radio"
                                name={`${ids}-publish`}
                                value={value}
                                checked={on}
                                onChange={() => onPublish(value)}
                                className="peer sr-only"
                            />
                            <span
                                aria-hidden="true"
                                data-checked={on ? '' : undefined}
                                className="ds-check ds-check--rad peer-focus-visible:border-acc peer-focus-visible:shadow-(--focus-ring)"
                            >
                                <Check className="size-3.25" strokeWidth={3} />
                            </span>
                            <span>
                                <span className="ds-opt-t block">
                                    {t(`publication.${value}`)}
                                </span>
                                <span className="ds-opt-s block">
                                    {t(`publication.${value}Text`)}
                                </span>
                            </span>
                        </label>
                    );
                })}
            </div>
            <div className="mt-4.5 grid grid-cols-2 gap-5 max-md:grid-cols-1">
                <div className="ds-field min-w-0">
                    <label htmlFor={field} className="ds-label">
                        {t('publication.date')}
                    </label>
                    <input
                        id={field}
                        type="datetime-local"
                        step={60}
                        min={later ? min : undefined}
                        value={releaseAt}
                        disabled={!later}
                        onChange={e => onReleaseAt(e.target.value)}
                        aria-invalid={later && error ? true : undefined}
                        aria-describedby={
                            later && error ? `${hint} ${note}` : note
                        }
                        className="ds-input num"
                    />
                    {later && error && (
                        <p id={hint} className="ds-hint">
                            {error}
                        </p>
                    )}
                    <p id={note} className={cn(NOTE, 'mt-0')}>
                        {hides
                            ? t('publication.hides', hides)
                            : t('publication.dateNote')}
                    </p>
                </div>
            </div>
        </>
    );
}
