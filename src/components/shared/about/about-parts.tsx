import { Camera } from 'lucide-react';
import Image from 'next/image';
import { getTranslations } from 'next-intl/server';

import { ABOUT_PHOTOS, type AboutPhotoKey } from '@/lib/about-photos';
import { cn } from '@/lib/utils';

/**
 * Общие части «О художнице» (лист `b49`, задача 33). Серверные: в них
 * только текст и картинки.
 */

/** Абзац рассказа: мера 62 знака и межстрочное 1,75 (токены `b49`). */
export const aboutText =
    'm-0 max-w-(--measure) text-base leading-(--leading) text-pretty text-t-1';

/** Метка над заголовком: «О художнице», «Свой заказ». */
export const eyebrow =
    'text-xs font-bold tracking-[0.16em] text-acc-text uppercase';

/** Заголовок раздела слева, содержимое справа; ниже 1024 — столбиком. */
export const sectionGrid =
    'grid grid-cols-[264px_minmax(0,1fr)] items-start gap-12 max-lg:grid-cols-1 max-lg:gap-6';

export function SectionTitle({
    id,
    title,
    sub,
}: {
    id: string;
    title: string;
    sub?: string;
}) {
    return (
        <div>
            <h2
                id={id}
                className="m-0 font-jane text-[30px] leading-[1.15] tracking-[0.05em] text-balance text-t-1 uppercase max-sm:text-2xl"
            >
                {title}
            </h2>
            {sub ? (
                <p className="mt-3 max-w-[28ch] text-[13px] leading-[1.6] text-t-3 max-lg:max-w-[56ch]">
                    {sub}
                </p>
            ) : null}
        </div>
    );
}

/**
 * Слова Jane — три части в одном порядке: кто и где сказал с пилюлей
 * языка, оригинал курсивом (`lang="it"` — экранный диктор читает его
 * по-итальянски), наш перевод мельче и тише с пометкой «Перевод».
 */
export async function JaneQuote({
    source,
    original,
    translation,
}: {
    source: string;
    original: string;
    translation: string;
}) {
    const t = await getTranslations('about.quote');

    return (
        <figure className="m-0 flex max-w-(--measure) flex-col gap-2.5">
            <figcaption className="flex flex-wrap items-center gap-2 text-[11.5px] tracking-[0.06em] text-t-3">
                <b className="font-semibold tracking-[0.04em] text-t-2">
                    {t('author')}
                </b>
                {source}
                <span className="inline-flex h-5.5 items-center rounded-pill bg-acc/14 px-2.25 text-[10.5px] font-bold tracking-[0.1em] text-acc-text uppercase">
                    {t('lang')}
                </span>
            </figcaption>
            <blockquote
                lang="it"
                className="m-0 text-[21px] leading-normal font-medium text-pretty text-t-1 italic before:content-['«'] after:content-['»'] max-sm:text-lg"
            >
                {original}
            </blockquote>
            <Translation>{translation}</Translation>
        </figure>
    );
}

/** Наш перевод с пометкой «Перевод:» — под цитатой и под крупной фразой. */
export async function Translation({
    children,
    className,
}: {
    children: React.ReactNode;
    className?: string;
}) {
    const t = await getTranslations('about.quote');

    return (
        <p
            className={cn(
                'm-0 text-[14.5px] leading-[1.6] text-t-2',
                className
            )}
        >
            <span className="text-t-3">{t('translation')}</span> {children}
        </p>
    );
}

/**
 * Фото страницы. Пока исходника от Jane нет (`ABOUT_PHOTOS`), на его месте
 * — ниша тех же пропорций с подписью, какой кадр нужен. Пропорции и
 * скругление задаёт `className`.
 */
export async function AboutPhoto({
    photo,
    className,
    sizes,
}: {
    photo: AboutPhotoKey;
    className?: string;
    sizes: string;
}) {
    const t = await getTranslations('about.photos');
    const src = ABOUT_PHOTOS[photo];

    if (src) {
        return (
            <div className={cn('relative overflow-hidden bg-well', className)}>
                <Image
                    src={src}
                    alt={t(photo)}
                    fill
                    sizes={sizes}
                    className="object-cover"
                />
            </div>
        );
    }

    return (
        <div
            data-photo-slot={photo}
            className={cn(
                'flex flex-col items-center justify-center gap-1.5 border border-dashed border-well-line bg-well p-3 text-center',
                className
            )}
        >
            <Camera
                aria-hidden="true"
                className="size-5 text-t-3"
                strokeWidth={1.6}
            />
            <span className="text-[10.5px] font-bold tracking-[0.1em] text-t-3 uppercase">
                {t('needed')}
            </span>
            <span className="text-xs leading-snug text-balance text-t-2">
                {t(photo)}
            </span>
        </div>
    );
}
