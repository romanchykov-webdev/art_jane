'use client';

import {
    ArrowUpFromLine,
    Check,
    Cpu,
    TriangleAlert,
    type LucideIcon,
} from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import Image from 'next/image';
import { useId, useRef } from 'react';

import { Button } from '@/components/ui/button';
import { failedFrames, type SpinNode } from '@/lib/spin-node';
import { cn } from '@/lib/utils';

import type { SpinError } from './use-spin';

interface Props {
    node: SpinNode;
    error: SpinError | null;
    /** Заголовок шага и подпись — классы формы. */
    h3: string;
    onChoose: (files: File[]) => void;
    onUpload: () => void;
    onRetry: () => void;
    onRemove: () => void;
}

/**
 * HEIC и HEIF в списке нарочно: кадры в них не берутся (`orderFrames`,
 * отказ `heic`), но без них окно выбора спрятало бы снимки с iPhone, и
 * владелец не узнал бы, почему их нет и что с ними сделать.
 */
const ACCEPT =
    'image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif';

/**
 * Шаг «4. Вращение 360°» (задача 39, лист `b41`, `.fm-spin`): ниша с
 * галочкой и строкой состояния, ниже — тело узла по состоянию. Состояния
 * `b41`, кроме «Прервано» (задача 40). Тексты — с листа дословно.
 *
 * Галочка — настоящий `checkbox`: выключенная открывает выбор файлов,
 * включённая (вне сжатия и загрузки) убирает съёмку.
 */
export function SpinStep({
    node,
    error,
    h3,
    onChoose,
    onUpload,
    onRetry,
    onRemove,
}: Props) {
    const t = useTranslations('panel.form.spin');
    const steps = useTranslations('panel.form.steps');
    const format = useFormatter();
    const ids = useId();
    const picker = useRef<HTMLInputElement>(null);
    const busy = node.kind === 'compressing' || node.kind === 'uploading';
    const on = node.kind !== 'off';
    const b = (chunks: React.ReactNode) => <b>{chunks}</b>;
    const code = (chunks: React.ReactNode) => (
        <code className="font-mono text-[11.5px]">{chunks}</code>
    );
    const pick = () => picker.current?.click();

    const lead = (() => {
        switch (node.kind) {
            case 'off':
                return t('off');
            case 'selected':
                return t.rich('selected', { count: node.files.length, b });
            case 'compressing':
                return t('compressing');
            case 'uploading':
                return t('uploading');
            case 'failed':
                return t('failed', {
                    frames: failedFrames(node.failed).length,
                });
            case 'placed':
                return node.bytes === null
                    ? t.rich('placedNoSize', { frames: node.frames, b })
                    : t.rich('placed', {
                          frames: node.frames,
                          // Не «0 МБ»: меньше 0,1 показываем как 0,1.
                          size: format.number(
                              Math.max(node.bytes / 1_000_000, 0.1),
                              {
                                  maximumFractionDigits:
                                      node.bytes < 10e6 ? 1 : 0,
                              }
                          ),
                          b,
                      });
        }
    })();

    return (
        <>
            <h3 className={cn(h3, 'mt-8.5')}>{steps('spin')}</h3>
            <div
                data-testid="spin"
                data-state={node.kind}
                className="rounded-xl border border-well-line bg-well px-5.5 py-5 shadow-[inset_0_1px_3px_var(--well-deep),inset_0_-1px_0_var(--well-lip)]"
            >
                <input
                    ref={picker}
                    type="file"
                    multiple
                    accept={ACCEPT}
                    aria-label={t('inputLabel')}
                    data-testid="spin-input"
                    tabIndex={-1}
                    onChange={e => {
                        onChoose(Array.from(e.target.files ?? []));
                        // Те же файлы ещё раз — тоже выбор.
                        e.target.value = '';
                    }}
                    className="sr-only"
                />
                <label
                    htmlFor={`${ids}-toggle`}
                    className={cn(
                        'flex items-start gap-3.25',
                        busy ? 'cursor-progress' : 'cursor-pointer'
                    )}
                >
                    <input
                        id={`${ids}-toggle`}
                        type="checkbox"
                        checked={on}
                        disabled={busy}
                        aria-describedby={`${ids}-lead`}
                        data-testid="spin-toggle"
                        onChange={() => (on ? onRemove() : pick())}
                        className="peer sr-only"
                    />
                    <span
                        aria-hidden="true"
                        data-checked={on ? '' : undefined}
                        data-disabled={busy ? '' : undefined}
                        className="ds-check peer-focus-visible:border-acc peer-focus-visible:shadow-(--focus-ring)"
                    >
                        <Check className="size-3.25" strokeWidth={3} />
                    </span>
                    <span className="min-w-0">
                        <span className="block text-sm leading-[1.4] font-medium text-t-1">
                            {t('title')}
                        </span>
                        <span
                            id={`${ids}-lead`}
                            data-testid="spin-lead"
                            aria-live="polite"
                            className="mt-1.25 block text-[12.5px] leading-[1.55] text-t-2 [&_b]:font-semibold [&_b]:text-t-1"
                        >
                            {lead}
                        </span>
                    </span>
                </label>
                {error && (
                    <p
                        role="alert"
                        data-testid="spin-error"
                        className="mt-3 text-[12.5px] leading-[1.55] font-medium text-danger"
                    >
                        {spinErrorText(t, error)}
                    </p>
                )}

                {node.kind !== 'off' && (
                    <div className="mt-4.5 flex flex-col gap-3.5 border-t border-well-line pt-4.5">
                        {node.kind === 'selected' && (
                            <>
                                <Actions>
                                    <Button
                                        type="button"
                                        onClick={onUpload}
                                        data-testid="spin-upload"
                                        className="max-sm:w-full"
                                    >
                                        <ArrowUpFromLine aria-hidden="true" />
                                        {t('upload')}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={pick}
                                        className="max-sm:w-full"
                                    >
                                        {t('chooseOther')}
                                    </Button>
                                </Actions>
                                <Why>{t.rich('selectedWhy', { b, code })}</Why>
                            </>
                        )}

                        {node.kind === 'compressing' && (
                            <>
                                <Phase
                                    icon={Cpu}
                                    label={t('compressPhase', {
                                        done: node.done,
                                        total: node.total,
                                    })}
                                    value={percent(node.done, node.total)}
                                />
                                <Bar done={node.done} total={node.total} />
                                <Why>
                                    {t.rich('compressWhy', {
                                        files: node.total * 3,
                                        total: node.total,
                                        b,
                                    })}
                                </Why>
                            </>
                        )}

                        {node.kind === 'uploading' && (
                            <>
                                <Phase
                                    icon={ArrowUpFromLine}
                                    label={t('uploadPhase', {
                                        done: node.done,
                                        total: node.total,
                                    })}
                                    value={percent(node.done, node.total)}
                                />
                                <Bar done={node.done} total={node.total} />
                                <Why>{t.rich('uploadWhy', { b })}</Why>
                            </>
                        )}

                        {node.kind === 'failed' && (
                            <>
                                <Phase
                                    icon={TriangleAlert}
                                    tone="err"
                                    label={t('failedPhase', {
                                        files: node.failed.length,
                                    })}
                                    value={t('count', {
                                        done: node.done,
                                        total: node.frames * 3,
                                    })}
                                />
                                <Bar
                                    done={node.done}
                                    total={node.frames * 3}
                                    tone="err"
                                />
                                <Why testId="spin-failed-frames">
                                    {t.rich('failedWhy', {
                                        numbers: format.list(
                                            failedFrames(node.failed).map(n =>
                                                String(n).padStart(3, '0')
                                            ),
                                            { type: 'conjunction' }
                                        ),
                                        files: node.failed.length,
                                        b,
                                    })}
                                </Why>
                                <Actions>
                                    <Button
                                        type="button"
                                        onClick={onRetry}
                                        data-testid="spin-retry"
                                        className="max-sm:w-full"
                                    >
                                        {t('retry', {
                                            frames: failedFrames(node.failed)
                                                .length,
                                        })}
                                    </Button>
                                </Actions>
                            </>
                        )}

                        {node.kind === 'placed' && (
                            <>
                                <Phase
                                    icon={Check}
                                    tone="ok"
                                    label={t('placedPhase')}
                                    value={t('count', {
                                        done: node.frames * 3,
                                        total: node.frames * 3,
                                    })}
                                />
                                <Bar
                                    done={node.frames * 3}
                                    total={node.frames * 3}
                                    tone="ok"
                                />
                                {node.previews && (
                                    <>
                                        <div
                                            data-testid="spin-strip"
                                            className="grid grid-cols-3 gap-2.5"
                                        >
                                            {node.previews.urls.map(
                                                (url, i) => {
                                                    const number = String(
                                                        node.previews!.numbers[
                                                            i
                                                        ]
                                                    ).padStart(3, '0');
                                                    return (
                                                        <span
                                                            key={i}
                                                            className="relative aspect-square overflow-hidden rounded-lg border border-well-line bg-well"
                                                        >
                                                            <Image
                                                                src={url}
                                                                alt={t(
                                                                    'frameAlt',
                                                                    {
                                                                        number,
                                                                    }
                                                                )}
                                                                fill
                                                                sizes="(max-width: 640px) 33vw, 200px"
                                                                unoptimized
                                                                className="object-cover"
                                                            />
                                                            <b className="absolute bottom-1.5 left-1.5 inline-flex h-5 items-center rounded-pill bg-[color-mix(in_srgb,var(--t-1)_84%,transparent)] px-1.75 text-[10.5px] font-bold text-sub-base tabular-nums">
                                                                {number}
                                                            </b>
                                                        </span>
                                                    );
                                                }
                                            )}
                                        </div>
                                        <p className="text-center text-xs text-t-3">
                                            {t('stripCaption')}
                                        </p>
                                    </>
                                )}
                                <Actions>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={pick}
                                        data-testid="spin-replace"
                                        className="max-sm:w-full"
                                    >
                                        {t('replace')}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={onRemove}
                                        data-testid="spin-remove"
                                        className="max-sm:w-full"
                                    >
                                        {t('remove')}
                                    </Button>
                                </Actions>
                            </>
                        )}
                    </div>
                )}
            </div>
        </>
    );
}

type SpinT = ReturnType<typeof useTranslations<'panel.form.spin'>>;

function spinErrorText(t: SpinT, error: SpinError): string {
    switch (error.problem) {
        case 'notImage':
        case 'heic':
        case 'noNumber':
        case 'duplicate':
            return t(`errors.${error.problem}`, { name: error.name });
        case 'tooFew':
        case 'tooMany':
            return t(`errors.${error.problem}`, { count: error.count });
        default:
            return t(`errors.${error.problem}`);
    }
}

function percent(done: number, total: number): string {
    return `${total === 0 ? 0 : Math.floor((done / total) * 100)}\u00a0%`;
}

function Actions({ children }: { children: React.ReactNode }) {
    return <div className="flex flex-wrap gap-2">{children}</div>;
}

function Why({
    children,
    testId,
}: {
    children: React.ReactNode;
    testId?: string;
}) {
    return (
        <p
            data-testid={testId}
            className="text-[12.5px] leading-[1.6] text-t-3 [&_b]:font-semibold [&_b]:text-t-2"
        >
            {children}
        </p>
    );
}

/** Строка фазы (`.fm-phase`): слева — что идёт, справа — сколько. */
function Phase({
    icon: Icon,
    label,
    value,
    tone,
}: {
    icon: LucideIcon;
    label: string;
    value: string;
    tone?: 'ok' | 'err';
}) {
    return (
        <div
            data-testid="spin-phase"
            className="flex items-baseline justify-between gap-3.5"
        >
            <b
                className={cn(
                    'inline-flex items-center gap-1.5 text-[13.5px] font-semibold',
                    tone === 'ok'
                        ? 'text-ok'
                        : tone === 'err'
                          ? 'text-danger'
                          : 'text-t-1'
                )}
            >
                <Icon
                    aria-hidden="true"
                    className="size-3.5 self-center"
                    strokeWidth={tone === 'ok' ? 2.6 : 1.9}
                />
                {label}
            </b>
            <span className="text-[12.5px] text-t-2 tabular-nums">{value}</span>
        </div>
    );
}

/** Полоса (`.ad-prog`): ниша, внутри — заливка акцентом, ок или ошибкой. */
function Bar({
    done,
    total,
    tone,
}: {
    done: number;
    total: number;
    tone?: 'ok' | 'err';
}) {
    const width = total === 0 ? 0 : Math.min(100, (done / total) * 100);
    return (
        <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={done}
            className="h-2 overflow-hidden rounded-pill border border-well-line bg-well shadow-[inset_0_1px_3px_var(--well-deep)]"
        >
            <i
                className={cn(
                    'block h-full rounded-pill shadow-[inset_0_1px_0_var(--lift-edge)] transition-[width] duration-200 motion-reduce:transition-none',
                    tone === 'ok'
                        ? 'bg-ok'
                        : tone === 'err'
                          ? 'bg-danger'
                          : 'bg-acc'
                )}
                style={{ width: `${width}%` }}
            />
        </div>
    );
}
