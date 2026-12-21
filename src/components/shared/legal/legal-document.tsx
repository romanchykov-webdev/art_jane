'use client';

import { useCallback, useEffect, useState } from 'react';

import {
    Disclosure,
    DisclosurePanel,
    DisclosureTrigger,
} from '@/components/ui/disclosure';
import { sectionFromHash, type LegalSection } from '@/lib/legal';
import { cn } from '@/lib/utils';

export interface LegalDocumentSection {
    id: LegalSection;
    title: string;
    sub: string;
    body: React.ReactNode;
}

/**
 * Оглавление и разделы «Документов» (лист `b50`, задача 33). Разделы —
 * примитив «Раскрытие» (`ui/disclosure`), по умолчанию свёрнуты.
 *
 * Якорь раздела (`/legal#returns`) открывает его и прокручивает к нему —
 * при загрузке, при смене якоря и при нажатии на ссылку с якорем этой же
 * страницы: в оглавлении, в футере («Связь»). Последнее ловится нажатием,
 * а не событием адреса: переход next/link на ту же страницу меняет адрес
 * через `history.pushState`, и `hashchange` не приходит.
 *
 * Подсвечен в оглавлении раздел, открытый последним (`aria-current`), —
 * на листе подсвечен один, хотя открыты три.
 *
 * Свёрнутый текст остаётся в разметке (`hidden="until-found"`): его
 * находит поиск по странице и открывает раздел сам.
 */
export function LegalDocument({
    head,
    sections,
    tocTitle,
    tocLabel,
}: {
    head: React.ReactNode;
    sections: readonly LegalDocumentSection[];
    tocTitle: string;
    tocLabel: string;
}) {
    const [open, setOpen] = useState<ReadonlySet<LegalSection>>(
        () => new Set()
    );
    const [active, setActive] = useState<LegalSection | null>(null);

    const reveal = useCallback((id: LegalSection) => {
        setOpen(prev => (prev.has(id) ? prev : new Set(prev).add(id)));
        setActive(id);
        // Прокрутка — когда раздел уже раскрыт. Плавность и её отключение
        // при уменьшенном движении — из CSS (`scroll-smooth` на <html>).
        requestAnimationFrame(() =>
            document.getElementById(id)?.scrollIntoView({ block: 'start' })
        );
    }, []);

    useEffect(() => {
        const fromLocation = () => {
            const id = sectionFromHash(window.location.hash);
            if (id) reveal(id);
        };

        // Фаза перехвата: next/link отменяет действие ссылки по умолчанию
        // ещё до всплытия, а нам нужно лишь узнать, куда она ведёт.
        const onClick = (event: MouseEvent) => {
            if (
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
            )
                return;
            const anchor =
                event.target instanceof Element
                    ? event.target.closest('a[href]')
                    : null;
            if (!(anchor instanceof HTMLAnchorElement)) return;

            const url = new URL(anchor.href);
            if (
                url.origin !== window.location.origin ||
                url.pathname !== window.location.pathname
            )
                return;
            const id = sectionFromHash(url.hash);
            if (id) reveal(id);
        };

        fromLocation();
        window.addEventListener('hashchange', fromLocation);
        window.addEventListener('popstate', fromLocation);
        document.addEventListener('click', onClick, true);
        return () => {
            window.removeEventListener('hashchange', fromLocation);
            window.removeEventListener('popstate', fromLocation);
            document.removeEventListener('click', onClick, true);
        };
    }, [reveal]);

    const toggle = (id: LegalSection, next: boolean) => {
        setOpen(prev => {
            const set = new Set(prev);
            if (next) set.add(id);
            else set.delete(id);
            return set;
        });
        setActive(current => (next ? id : current === id ? null : current));
    };

    return (
        <div className="grid grid-cols-[240px_minmax(0,1fr)] items-start gap-16 max-lg:grid-cols-1 max-lg:gap-8">
            {/* Ниже 1024 оглавление сбоку съедает колонку текста — оно
                уходит наверх пилюлями с переносом, без прокрутки вбок
                (решение владельца 14 ноября). */}
            <nav
                aria-label={tocLabel}
                className="sticky top-6 flex flex-col gap-0.5 pt-1.5 max-lg:static max-lg:flex-row max-lg:flex-wrap max-lg:gap-2 max-lg:pt-0"
            >
                <span className="mb-2.5 text-[11px] font-bold tracking-[0.14em] text-t-3 uppercase max-lg:hidden">
                    {tocTitle}
                </span>
                {sections.map((section, index) => {
                    const on = active === section.id;
                    return (
                        <a
                            key={section.id}
                            href={`#${section.id}`}
                            aria-current={on ? 'location' : undefined}
                            className={cn(
                                'flex items-baseline gap-2.5 rounded-pill py-1.75 text-[13.5px] outline-none transition-colors duration-150 focus-visible:underline focus-visible:underline-offset-4',
                                'max-lg:h-8.5 max-lg:flex-none max-lg:items-center max-lg:border max-lg:border-well-line max-lg:bg-well max-lg:px-3.5 max-lg:py-0 max-lg:whitespace-nowrap',
                                on
                                    ? 'font-semibold text-t-1'
                                    : 'text-t-2 hover:text-t-1'
                            )}
                        >
                            <b
                                aria-hidden="true"
                                className={cn(
                                    'num w-3.5 text-[11.5px] font-semibold max-lg:w-auto',
                                    on ? 'text-acc-text' : 'text-t-3'
                                )}
                            >
                                {index + 1}
                            </b>
                            {section.title}
                        </a>
                    );
                })}
            </nav>

            <div className="flex max-w-180 min-w-0 flex-col gap-5">
                {head}
                {sections.map((section, index) => (
                    <div
                        key={section.id}
                        id={section.id}
                        className="scroll-mt-6 [&_.ds-disc-k]:text-base [&_.ds-disc-k]:font-semibold [&_.ds-disc-k]:tracking-[0.01em] [&_.ds-disc-k]:text-t-1 [&_.ds-disc-s]:text-[13px]"
                    >
                        <Disclosure
                            open={open.has(section.id)}
                            onOpenChange={next => toggle(section.id, next)}
                        >
                            <DisclosureTrigger
                                label={
                                    <>
                                        <b
                                            aria-hidden="true"
                                            className="num mr-2.5 font-semibold text-t-3"
                                        >
                                            {index + 1}
                                        </b>
                                        {section.title}
                                    </>
                                }
                                sub={section.sub}
                            />
                            {/* Отступы — внутри: свёрнутая панель
                                (`until-found`) не должна оставлять пустое
                                место. */}
                            <DisclosurePanel hiddenUntilFound>
                                <div className="flex flex-col gap-3.5 pt-4.5 pb-1">
                                    {section.body}
                                </div>
                            </DisclosurePanel>
                        </Disclosure>
                    </div>
                ))}
            </div>
        </div>
    );
}
