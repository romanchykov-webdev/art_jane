import { TabsTrigger } from '@/components/ui/tabs';

interface TabTriggerItemProps {
    value: string;
    label: string;
    count: number;
}

/**
 * Вкладка профиля (лист `b35`, `.pf-tab`): `ui/tabs` задачи 23 — ниша с
 * переезжающим выступом. Высота 56 и шрифт 15 — по борду (решение
 * владельца 17 декабря): высота стоит на самой вкладке, а у полосы своей
 * нет — она растёт вместе со вкладками, и прежний сбой (полоса `md:h-16`
 * выше вкладок `md:h-10`) не вернётся.
 *
 * Счётчик — отдельная пилюля (`.pf-n`), а не «(4)» в подписи: русская
 * подпись длиннее, и число заголовочным шрифтом читалось бы как часть
 * названия. На выбранной вкладке пилюля — в цвет текста на выступе.
 */
export function TabTriggerItem({ value, label, count }: TabTriggerItemProps) {
    return (
        <TabsTrigger value={value} className="group h-14 gap-2.5 text-[15px]">
            {label}
            <span
                data-testid="tab-count"
                className="num inline-flex h-5.5 min-w-6.5 items-center justify-center rounded-pill border border-well-line bg-well px-2 font-sans text-xs font-semibold tracking-normal text-t-2 group-data-[state=active]:border-acc-on/24 group-data-[state=active]:bg-acc-on/14 group-data-[state=active]:text-acc-on"
            >
                {count}
            </span>
        </TabsTrigger>
    );
}
