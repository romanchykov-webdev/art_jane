'use client';

import { ImagePlus, Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Image from 'next/image';
import { useId, useState } from 'react';

import { cn } from '@/lib/utils';

interface Props {
    side: 'front' | 'back';
    /** Что показать: адрес сохранённого фото или `blob:` только что выбранного. */
    preview: string | null;
    uploading: boolean;
    invalid: boolean;
    onFile: (file: File) => void;
}

/**
 * Слот фотографии (`b41`, `.fm-slot`): 3 : 4, пустой — пунктир по нише со
 * значком и подсказкой; заполненный — фото, бирка стороны слева сверху и
 * полоса «Заменить» снизу. Файл выбирают нажатием или перетаскивают.
 *
 * Весь слот — `<label>` у скрытого `<input type="file">`: нажатие и
 * клавиатура открывают выбор файла без своего кода.
 */
export function PhotoSlot({
    side,
    preview,
    uploading,
    invalid,
    onFile,
}: Props) {
    const t = useTranslations('panel.form.photo');
    const inputId = useId();
    const [over, setOver] = useState(false);
    const name = t(side);

    const take = (files: FileList | null) => {
        const file = files?.[0];
        if (file) onFile(file);
    };

    return (
        <label
            htmlFor={inputId}
            data-testid={`photo-slot-${side}`}
            data-filled={preview ? 'true' : 'false'}
            onDragOver={e => {
                e.preventDefault();
                setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={e => {
                e.preventDefault();
                setOver(false);
                if (!uploading) take(e.dataTransfer.files);
            }}
            className={cn(
                'relative block aspect-3/4 cursor-pointer overflow-hidden rounded-lg outline-none',
                'has-[input:focus-visible]:shadow-(--focus-ring)',
                preview
                    ? 'bg-well'
                    : 'flex flex-col items-center justify-center gap-2.5 border border-dashed border-well-line bg-well px-5 text-center shadow-[inset_0_1px_3px_var(--well-deep),inset_0_-1px_0_var(--well-lip)]',
                over && 'border-acc bg-acc/10',
                invalid && !preview && 'border-danger-line bg-danger-soft',
                uploading && 'cursor-progress'
            )}
        >
            {/* HEIC и HEIF в `accept` нарочно, как у съёмки: фото в них не
                берётся (`photoProblem`, отказ `heic`), но без них окно выбора
                спрятало бы снимки с iPhone, и владелец не узнал бы почему. */}
            <input
                id={inputId}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif"
                aria-label={t('inputLabel', { side: name })}
                aria-invalid={invalid && !preview ? true : undefined}
                disabled={uploading}
                onChange={e => {
                    take(e.target.files);
                    // Тот же файл ещё раз — тоже выбор.
                    e.target.value = '';
                }}
                className="sr-only"
            />

            {preview ? (
                <>
                    <Image
                        src={preview}
                        alt=""
                        fill
                        sizes="(max-width: 640px) 100vw, 440px"
                        unoptimized={preview.startsWith('blob:')}
                        className="object-cover"
                    />
                    <span className="absolute top-3 left-3 inline-flex h-5.75 items-center rounded-pill bg-sub-base/85 px-2.5 text-[10.5px] font-bold tracking-[0.1em] text-t-1 uppercase backdrop-blur">
                        {name}
                    </span>
                    <span className="absolute inset-x-0 bottom-0 flex h-10 items-center justify-center bg-[color-mix(in_srgb,var(--t-1)_82%,transparent)] text-[11.5px] tracking-[0.1em] text-sub-base uppercase">
                        <span className="underline underline-offset-3">
                            {t('replace')}
                        </span>
                    </span>
                </>
            ) : (
                <>
                    <ImagePlus
                        aria-hidden="true"
                        className="size-6.5 text-t-3"
                        strokeWidth={1.6}
                    />
                    <span className="text-[13px] font-semibold text-t-2">
                        {name}
                    </span>
                    <span className="max-w-[22ch] text-xs leading-[1.5] text-t-3">
                        {t('choose')}
                    </span>
                </>
            )}

            {uploading && (
                <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-sub-base/70 text-[12.5px] text-t-2 backdrop-blur-sm">
                    <Loader2
                        aria-hidden="true"
                        className="size-5 animate-spin"
                    />
                    {t('uploading')}
                </span>
            )}
        </label>
    );
}
