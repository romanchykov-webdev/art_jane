'use client';

import { MapPin, User } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { DetailsSection } from '@/components/shared/profile/details-section';
import {
    Disclosure,
    DisclosurePanel,
    DisclosureTrigger,
} from '@/components/ui/disclosure';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
    DETAILS_SECTIONS,
    hasDetails,
    type StoredDetails,
} from '@/lib/validations/profile-details';

interface ProfileDetailsProps {
    details: StoredDetails;
    email: string;
}

const ICONS = { recipient: User, address: MapPin } as const;

/**
 * Плашка «Мои данные» в шапке профиля (задача 32, лист `b38`): данные,
 * которые форма оформления подставит в следующий заказ. Примитив —
 * раскрытие `ui/disclosure.tsx`; плашка остаётся единственным стеклом,
 * всё внутри — рельефом: переключатель разделов — ниша с выступом, поля —
 * ниши.
 *
 * - Покой с данными — тихая строка «Мои данные»; без данных (ни одно из
 *   восьми полей не заполнено) — зовущая: «Заполнить данные для доставки».
 * - Раскрытая плашка стоит в потоке и отжимает вкладки вниз, а не
 *   накрывает. Закрывается только нажатием: ни успех, ни отказ её не
 *   сворачивают.
 * - Два раздела, «Получатель» и «Адрес доставки», у каждого своя
 *   «Сохранить». Оба остаются смонтированными: набранное в одном не
 *   пропадает, пока смотришь другой. Панель раскрытия — тоже
 *   (`keepMounted`): набранное переживает и сворачивание плашки.
 *
 * Сохранённое держится здесь: после ответа экшена строка и «изменилось» в
 * разделах считаются от нового, без перезагрузки.
 */
export function ProfileDetails({ details, email }: ProfileDetailsProps) {
    const t = useTranslations('profile.details');
    const [saved, setSaved] = useState(details);
    const isCalling = !hasDetails(saved);

    return (
        <Disclosure>
            <DisclosureTrigger
                call={isCalling}
                label={isCalling ? t('call') : t('title')}
                sub={isCalling ? t('callSub') : undefined}
                className="mt-5 pt-4.5 md:mt-6 md:pt-5"
            />
            <DisclosurePanel keepMounted className="mt-5.5">
                <Tabs defaultValue="recipient" className="flex flex-col gap-5">
                    <TabsList
                        aria-label={t('sections.label')}
                        className="grid grid-cols-1 max-md:rounded-[27px] md:grid-cols-2"
                    >
                        {DETAILS_SECTIONS.map(section => {
                            const Icon = ICONS[section];
                            return (
                                <TabsTrigger key={section} value={section}>
                                    <Icon
                                        className="size-[15px]"
                                        strokeWidth={1.9}
                                        aria-hidden="true"
                                    />
                                    {t(`sections.${section}`)}
                                </TabsTrigger>
                            );
                        })}
                    </TabsList>
                    {DETAILS_SECTIONS.map(section => (
                        <TabsContent
                            key={section}
                            value={section}
                            forceMount
                            className="mt-0 data-[state=inactive]:hidden"
                        >
                            <DetailsSection
                                section={section}
                                saved={saved}
                                onSaved={next =>
                                    setSaved(current => ({
                                        ...current,
                                        ...next,
                                    }))
                                }
                                email={email}
                            />
                        </TabsContent>
                    ))}
                </Tabs>
            </DisclosurePanel>
        </Disclosure>
    );
}
