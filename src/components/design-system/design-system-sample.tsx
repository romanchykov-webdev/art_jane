'use client';

import {
    Heart,
    CircleAlert,
    CircleCheck,
    TriangleAlert,
    X,
    ChevronLeft,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import {
    Disclosure,
    DisclosurePanel,
    DisclosureTrigger,
} from '@/components/ui/disclosure';
import { Input } from '@/components/ui/input';
import {
    Sheet,
    SheetContent,
    SheetHeader,
    SheetTitle,
    SheetTrigger,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

/*
 * Образец дизайн-системы. Порядок разделов — как на листе b0: подложка,
 * стекло, рельеф, затемнение, скругления, цвет, шрифт, элементы.
 * Надписи — прямо в коде, без словаря: это инструмент, а не экран.
 */

type Theme = 'light' | 'dark';

/** Тема ставится классом `.dark` на <html>, как её включит К10. */
function useSampleTheme() {
    const [theme, setTheme] = useState<Theme>('light');

    useEffect(() => {
        const root = document.documentElement;
        root.classList.toggle('dark', theme === 'dark');
        return () => root.classList.remove('dark');
    }, [theme]);

    return [theme, setTheme] as const;
}

export function DesignSystemSample() {
    const [theme, setTheme] = useSampleTheme();

    return (
        <div className="mx-auto w-full max-w-[1280px] px-4 pb-24 pt-10 sm:px-8 lg:px-12">
            <header className="glass glass--film sticky top-3 z-40 mb-12 flex items-center gap-3 py-2 pl-5 pr-2">
                <span className="font-jane min-w-0 truncate text-[15px] uppercase tracking-[0.1em]">
                    Jane Art · дизайн-система
                </span>
                <div
                    role="group"
                    aria-label="Тема"
                    className="ds-seg niche ml-auto w-[184px] shrink-0 sm:w-[220px]"
                >
                    {(['light', 'dark'] as const).map(value => (
                        <button
                            key={value}
                            type="button"
                            aria-pressed={theme === value}
                            onClick={() => setTheme(value)}
                            className={cn(
                                'ds-seg-i h-9 text-[12px]',
                                theme === value && 'raised'
                            )}
                        >
                            {value === 'light' ? 'Светлая' : 'Тёмная'}
                        </button>
                    ))}
                </div>
            </header>

            <h1 className="font-jane mb-2 text-[26px] uppercase tracking-[0.08em]">
                Дизайн-система
            </h1>
            <Lead>
                Внутренняя страница для сверки кода с листом «Дизайн-система»
                (b0) борда. Токены — <Code>src/app/globals.css</Code>, элементы
                — <Code>src/components/ui/</Code>. Тёмная тема включается здесь
                переключателем; на сайте — в шаге К10, по настройке устройства.
            </Lead>

            <Substrate />
            <GlassSection />
            <Relief />
            <Dim />
            <Radii />
            <Colors />
            <Typography />
            <Buttons />
            <Fields />
            <Choice />
            <TabsSection />
            <Overlays />
            <Toasts />
            <Spacing />
        </div>
    );
}

/* ── разметка разделов ── */

function H2({ children }: { children: React.ReactNode }) {
    return (
        <h2 className="mb-3.5 mt-14 text-[13px] font-bold uppercase tracking-[0.14em] text-acc-text">
            {children}
        </h2>
    );
}

function Lead({ children }: { children: React.ReactNode }) {
    return (
        <p className="mb-8 max-w-[76ch] text-sm leading-[1.65] text-t-2">
            {children}
        </p>
    );
}

function Code({ children }: { children: React.ReactNode }) {
    return (
        <code className="font-mono text-[12.5px] text-acc-text">
            {children}
        </code>
    );
}

/** Демо-плитка на подложке, как `.ds-demo` на борде. */
function Demo({
    cap,
    className,
    children,
    theme,
}: {
    cap: string;
    className?: string;
    children: React.ReactNode;
    theme?: Theme;
}) {
    return (
        <div
            className={cn(
                'sub relative flex min-h-[190px] flex-col justify-center gap-3.5 overflow-hidden rounded-2xl border border-well-line p-7 pt-10',
                theme,
                className
            )}
        >
            <span className="absolute left-3.5 top-2.5 text-[11px] uppercase tracking-[0.1em] text-t-3">
                {cap}
            </span>
            {children}
        </div>
    );
}

function Grid({ cols, children }: { cols: 2 | 3; children: React.ReactNode }) {
    return (
        <div
            className={cn(
                'grid grid-cols-1 gap-6',
                cols === 2 ? 'md:grid-cols-2' : 'md:grid-cols-2 lg:grid-cols-3'
            )}
        >
            {children}
        </div>
    );
}

function Pre({ children }: { children: React.ReactNode }) {
    return (
        <pre className="niche mt-4 overflow-x-auto rounded-xl px-[22px] py-5 font-mono text-[12.5px] leading-[1.75] text-t-1">
            {children}
        </pre>
    );
}

/* ── подложка ── */

function Substrate() {
    return (
        <>
            <H2>Подложка</H2>
            <Lead>
                Тёплый янтарный подмалёвок из трёх мягких пятен в гамме акцента.
                Зафиксирован за всем приложением: под этой страницей лежит он
                же. Размеры пятен — доли ширины экрана, а не пиксели.
            </Lead>
            <Grid cols={2}>
                {(['light', 'dark'] as const).map(t => (
                    <Demo
                        key={t}
                        cap={t === 'light' ? 'Светлая' : 'Тёмная'}
                        theme={t}
                    >
                        <div className="glass px-5 py-[18px]">
                            <b className="text-[15px]">Стекло на подложке</b>
                            <p className="mt-1 text-[13px] text-t-2">
                                {t === 'light'
                                    ? 'Цвет проступает сквозь материал'
                                    : 'Кромка ловит свет так же'}
                            </p>
                        </div>
                    </Demo>
                ))}
            </Grid>
        </>
    );
}

/* ── стекло ── */

function GlassSection() {
    return (
        <>
            <H2>Формула стекла</H2>
            <Lead>
                Одна на всё приложение, три высоты. Ключевой ингредиент —
                saturate(180%). Стекло — только плавающий слой; стекла в стекле
                не бывает; на экране не больше трёх-четырёх.
            </Lead>
            <Grid cols={2}>
                <Pre>
                    {`.glass {
  background: var(--g-tint);
  backdrop-filter: blur(20px) saturate(180%);
  border: 1px solid var(--g-line);
  border-radius: var(--r-xl);
  box-shadow: var(--g-shade),
              inset 0 1px 0 var(--g-edge);
}
.glass--film  { blur 12, --g-tint-film,  --r-pill }
.glass--sheet { blur 40, --g-tint-sheet }`}
                </Pre>
                <Demo cap="Три высоты" className="gap-3">
                    <div className="glass glass--film px-[18px] py-2.5 text-[13px]">
                        .glass--film · blur 12 · липкая шапка
                    </div>
                    <div className="glass px-[18px] py-3 text-[13px]">
                        .glass · blur 20 · карточки, тосты, плавающие кнопки
                    </div>
                    <div className="glass glass--sheet px-[18px] py-3 text-[13px]">
                        .glass--sheet · blur 40 · окна и шторки над затемнением
                    </div>
                </Demo>
            </Grid>
            <p className="mt-4 text-[13px] leading-[1.6] text-t-2">
                При системной настройке{' '}
                <Code>prefers-reduced-transparency: reduce</Code> размытие
                снимается и стекло становится плотной заливкой:{' '}
                <Code>--g-tint-sheet</Code> поверх <Code>--sub-base</Code>.
            </p>
        </>
    );
}

/* ── рельеф ── */

function Relief() {
    const cells = [
        [
            'niche',
            'Ниша',
            'внутри стекла: поля ввода, пилюли в покое, переключатель в модалке',
        ],
        ['raised', 'Выступ', 'выбранное: активная категория, активная вкладка'],
        [
            'glass',
            'Стекло',
            'плавающий слой над плотным: шторка, модалка, кнопки на снимке',
        ],
    ] as const;

    return (
        <>
            <H2>Рельеф</H2>
            <Lead>
                Свет падает сверху: у ниши тень на верхней кромке и светлая
                грань на нижней, у выступа — блик по верхней грани, тень-контакт
                и широкая тень-отрыв. Токены <Code>--well-deep</Code>,{' '}
                <Code>--well-lip</Code>, <Code>--lift-edge</Code>,{' '}
                <Code>--lift-near</Code>, <Code>--lift-far</Code>.
            </Lead>
            <Demo cap="Три отделки, одно освещение">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    {cells.map(([cls, name, note]) => (
                        <div key={cls} className="flex flex-col gap-2">
                            <div
                                className={cn(
                                    cls,
                                    'font-jane flex h-[52px] items-center justify-center rounded-pill text-[12.5px] uppercase tracking-[0.08em]'
                                )}
                            >
                                {name}
                            </div>
                            <span className="text-xs text-t-2">
                                <Code>.{cls}</Code> · {note}
                            </span>
                        </div>
                    ))}
                </div>
            </Demo>
        </>
    );
}

/* ── затемнение ── */

function Dim() {
    return (
        <>
            <H2>Затемнение</H2>
            <Lead>
                Под окном и шторкой — токен <Code>--dim</Code>: 42 % в светлой,
                56 % в тёмной. Страница читается сквозь окно и не спорит с ним.
                Два затемнения друг на друге запрещены.
            </Lead>
            <Grid cols={2}>
                {(['light', 'dark'] as const).map(t => (
                    <Demo
                        key={t}
                        cap={t === 'light' ? 'Светлая · 42 %' : 'Тёмная · 56 %'}
                        theme={t}
                        className="min-h-[150px] items-center"
                    >
                        <div className="absolute inset-x-6 top-12 grid grid-cols-3 gap-2">
                            {[0, 1, 2].map(i => (
                                <div
                                    key={i}
                                    className="h-16 rounded-xl bg-acc/60"
                                />
                            ))}
                        </div>
                        <div className="dim" />
                        <span className="glass glass--sheet font-jane relative z-[2] rounded-pill px-[18px] py-2.5 text-xs tracking-[0.06em]">
                            Окно поверх
                        </span>
                    </Demo>
                ))}
            </Grid>
        </>
    );
}

/* ── скругления ── */

function Radii() {
    const steps = [
        [
            '--r-pill',
            '999',
            'rounded-pill',
            'кнопки, вкладки, переключатели, пилюли, чипы, плашки статуса',
        ],
        ['--r', '10', 'rounded-lg', 'поля и строки выпадающих списков'],
        [
            '--r-lg',
            '14',
            'rounded-xl',
            'полоски, подсказки, строки списков, тосты',
        ],
        ['--r-xl', '18', 'rounded-2xl', 'карточки, панели, шторки'],
        ['--r-2xl', '24', 'rounded-3xl', 'окна и крупные карточки'],
    ] as const;

    return (
        <>
            <H2>Скругления</H2>
            <Lead>
                Нажимаемое носит таблетку, содержащее — прямоугольник. Класс
                Tailwind рядом с токеном — тот же радиус.
            </Lead>
            <Demo cap="Пять ступеней, одно правило">
                <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 lg:grid-cols-5">
                    {steps.map(([token, px, tw, note]) => (
                        <div key={token} className="flex flex-col gap-2">
                            <span
                                className={cn(
                                    'flex h-[52px] items-center justify-center text-[12.5px]',
                                    token === '--r-pill' ? 'raised' : 'niche'
                                )}
                                style={{ borderRadius: `var(${token})` }}
                            >
                                {px}
                            </span>
                            <span className="text-xs leading-[1.5] text-t-2">
                                <Code>{token}</Code> · <Code>{tw}</Code> ·{' '}
                                {note}
                            </span>
                        </div>
                    ))}
                </div>
            </Demo>
        </>
    );
}

/* ── цвет ── */

function Colors() {
    const groups = [
        {
            name: 'Акцент и семантика',
            items: [
                '--acc',
                '--acc-on',
                '--acc-text',
                '--ok',
                '--danger',
                '--danger-soft',
                '--danger-line',
            ],
        },
        { name: 'Текст', items: ['--t-1', '--t-2', '--t-3'] },
        {
            name: 'Подложка',
            items: ['--sub-base', '--sub-a', '--sub-b', '--sub-c'],
        },
        {
            name: 'Стекло',
            items: [
                '--g-tint',
                '--g-tint-film',
                '--g-tint-sheet',
                '--g-line',
                '--g-edge',
            ],
        },
        {
            name: 'Ниша, рельеф, затемнение',
            items: [
                '--well',
                '--well-line',
                '--well-deep',
                '--well-lip',
                '--lift-edge',
                '--lift-near',
                '--lift-far',
                '--dim',
            ],
        },
    ];

    return (
        <>
            <H2>Цвет</H2>
            <Lead>
                Акцент — <Code>#f59e0b</Code>, нейтрали тёплые. Янтарный значит
                «бренд», а не «внимание». Переменные shadcn (
                <Code>--primary</Code>, <Code>--border</Code>…) своих значений
                не держат — они выражены через эти токены.
            </Lead>
            <Grid cols={2}>
                {(['light', 'dark'] as const).map(t => (
                    <Demo
                        key={t}
                        cap={t === 'light' ? 'Светлая' : 'Тёмная'}
                        theme={t}
                        className="justify-start"
                    >
                        {groups.map(g => (
                            <div key={g.name}>
                                <p className="mb-2 text-xs font-semibold text-t-2">
                                    {g.name}
                                </p>
                                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                                    {g.items.map(v => (
                                        <span
                                            key={v}
                                            className="flex flex-col gap-1"
                                        >
                                            <i
                                                className="block h-10 rounded-lg border border-well-line"
                                                style={{
                                                    background: `var(${v})`,
                                                }}
                                            />
                                            <code className="font-mono text-[11px] text-t-3">
                                                {v}
                                            </code>
                                        </span>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </Demo>
                ))}
            </Grid>
        </>
    );
}

/* ── шрифт ── */

function Typography() {
    return (
        <>
            <H2>Шрифт</H2>
            <Lead>
                Заголовки — <Code>font-jane</Code>, текст и интерфейс — Inter,
                цены — табличными цифрами (<Code>num</Code>). Заголовочный шрифт
                выбирается по языку одним правилом в CSS: русский и английский —
                RushZone, кириллица и недостающие знаки сами уходят в Shantell
                Sans; итальянский — целиком Shantell Sans.
            </Lead>
            <Demo cap="Заголовки по языку" className="justify-start gap-5">
                <div className="flex flex-col gap-1">
                    <span className="text-[11px] uppercase tracking-[0.1em] text-t-3">
                        lang=&quot;ru&quot; · латиница RushZone, кириллица
                        Shantell Sans
                    </span>
                    <span className="font-jane text-[40px] uppercase leading-[1.1] tracking-[0.1em]">
                        Jane Art · Избранное
                    </span>
                    <span className="font-jane text-[22px] tracking-[0.04em] text-t-2">
                        Longsleeve «Ил Мио Мондо» · Оформление заказа!
                    </span>
                </div>
                <div lang="it" className="flex flex-col gap-1">
                    <span className="text-[11px] uppercase tracking-[0.1em] text-t-3">
                        lang=&quot;it&quot; · целиком Shantell Sans
                    </span>
                    <span className="font-jane text-[40px] uppercase leading-[1.1] tracking-[0.1em]">
                        Città · L&apos;arte
                    </span>
                    <span className="font-jane text-[22px] tracking-[0.04em] text-t-2">
                        L&apos;arte da indossare · Città di Milano · 150 €
                    </span>
                </div>
                <div lang="en" className="flex flex-col gap-1">
                    <span className="text-[11px] uppercase tracking-[0.1em] text-t-3">
                        lang=&quot;en&quot; · RushZone
                    </span>
                    <span className="font-jane text-[40px] uppercase leading-[1.1] tracking-[0.1em]">
                        Wearable art
                    </span>
                </div>
            </Demo>
            <div className="mt-6 flex flex-col gap-4">
                {(
                    [
                        [
                            '36 / font-jane / .1em',
                            'font-jane text-[36px] uppercase tracking-[0.1em]',
                            'Оформление заказа',
                        ],
                        [
                            '24 / font-jane / .06em',
                            'font-jane text-[24px] tracking-[0.06em]',
                            'Контактные данные',
                        ],
                        [
                            '17 / Inter 500',
                            'text-[17px] font-medium',
                            '1. Контактные данные',
                        ],
                        [
                            '15 / Inter 400',
                            'text-[15px]',
                            'Longsleeve «Il Mio Mondo» 2',
                        ],
                        [
                            '14 / Inter 400 / --t-2',
                            'text-sm text-t-2',
                            'Улица, дом, квартира',
                        ],
                        [
                            '20 / Inter 700 / num',
                            'num text-[20px] font-bold',
                            '1 275 €',
                        ],
                    ] as const
                ).map(([spec, cls, text]) => (
                    <div
                        key={spec}
                        className="flex flex-col gap-1 border-b border-well-line pb-3.5 sm:flex-row sm:items-baseline sm:gap-5"
                    >
                        <code className="w-[200px] flex-none font-mono text-[11.5px] text-t-3">
                            {spec}
                        </code>
                        <span className={cls}>{text}</span>
                    </div>
                ))}
            </div>
        </>
    );
}

/* ── кнопки ── */

function Buttons() {
    return (
        <>
            <H2>Кнопки — строгий стандарт</H2>
            <Lead>
                <Code>{'<Button>'}</Code>: обычная 44 · Inter 14/500 · обычный
                регистр; главная <Code>size=&quot;cta&quot;</Code> 56 · во всю
                ширину · заглавными, одна на экран или окно; значок —{' '}
                <Code>icon</Code> 44 или <Code>icon-cta</Code> 56. Высоту и
                шрифт кнопки на месте не переопределять.
            </Lead>
            <Grid cols={3}>
                <Demo cap="Обычная — 44">
                    <div className="flex flex-wrap items-center gap-3">
                        <Button>Сохранить</Button>
                        <Button variant="outline">Отмена</Button>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        <Button variant="danger">Удалить позицию</Button>
                        <Button disabled>Заполните форму</Button>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        <Button variant="danger" disabled>
                            Удалить
                        </Button>
                        <Button
                            variant="outline"
                            size="icon"
                            aria-label="В избранное"
                        >
                            <Heart />
                        </Button>
                    </div>
                    <p className="text-[13px] leading-[1.5] text-t-2">
                        default · outline · danger; недоступные; значок 44.
                    </p>
                </Demo>
                <Demo cap="Главная — 56">
                    <Button size="cta">Перейти к оплате</Button>
                    <div className="flex w-full gap-2.5">
                        <Button size="cta" className="flex-1">
                            В корзину
                        </Button>
                        <Button
                            variant="outline"
                            size="icon-cta"
                            className="glass"
                            aria-label="В избранное"
                        >
                            <Heart className="size-5" />
                        </Button>
                    </div>
                    <p className="text-[13px] leading-[1.5] text-t-2">
                        Значок рядом — квадрат высотой соседней кнопки.
                    </p>
                </Demo>
                <Demo cap="В строке · закрыть и назад">
                    <div className="niche flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-3 text-sm">
                        <span>Longsleeve «Il Mio Mondo» 2</span>
                        <b className="num font-semibold">150&nbsp;€</b>
                        <button type="button" className="ds-tlink">
                            Убрать
                        </button>
                    </div>
                    <div className="flex items-center gap-5">
                        <button
                            type="button"
                            className="ds-x"
                            aria-label="Закрыть"
                        >
                            <X className="size-4" />
                        </button>
                        <button
                            type="button"
                            className="ds-x"
                            aria-label="Назад"
                        >
                            <ChevronLeft className="size-4" />
                        </button>
                        <span className="text-[13px] leading-[1.5] text-t-2">
                            Видно 32, нажимается 44 × 44
                        </span>
                    </div>
                    <p className="text-[13px] leading-[1.5] text-t-2">
                        <Code>.ds-tlink</Code> и <Code>.ds-x</Code>.
                    </p>
                </Demo>
            </Grid>
        </>
    );
}

/* ── поля и статусы ── */

function Fields() {
    return (
        <>
            <H2>Поля и статус товара</H2>
            <Lead>
                Поле — ниша, не стекло: <Code>{'<Input>'}</Code>. Ошибку ставит{' '}
                <Code>aria-invalid</Code>; классы <Code>ds-input--focus</Code> и{' '}
                <Code>ds-input--err</Code> — только для показа состояния без
                взаимодействия.
            </Lead>
            <Grid cols={3}>
                <Demo cap="Поля — ниши" className="justify-start">
                    <label className="ds-field">
                        <span className="ds-label">Обычное</span>
                        <Input defaultValue="Milano" />
                    </label>
                    <label className="ds-field">
                        <span className="ds-label">В фокусе</span>
                        <Input
                            className="ds-input--focus"
                            defaultValue="+39 320 123 4567"
                        />
                    </label>
                    <label className="ds-field">
                        <span className="ds-label">С ошибкой</span>
                        <Input aria-invalid defaultValue="+39 320 12" />
                        <span className="ds-hint">Введите номер полностью</span>
                    </label>
                </Demo>
                <Demo
                    cap="Пустое, недоступное, многострочное"
                    className="justify-start"
                >
                    <label className="ds-field">
                        <span className="ds-label">С подсказкой внутри</span>
                        <Input placeholder="Улица, дом, квартира" />
                    </label>
                    <label className="ds-field">
                        <span className="ds-label">Недоступное</span>
                        <Input disabled defaultValue="jane@example.com" />
                    </label>
                    <label className="ds-field">
                        <span className="ds-label">Пожелания к заказу</span>
                        <textarea
                            className="ds-input ds-input--area resize-none"
                            defaultValue="Позвоните перед доставкой"
                        />
                    </label>
                </Demo>
                <Demo cap="Статус товара">
                    <div className="flex flex-wrap gap-2.5">
                        <span className="ds-badge ds-badge--ok">В наличии</span>
                        <span className="ds-badge ds-badge--hold">
                            Забронирован
                        </span>
                        <span className="ds-badge ds-badge--sold">Продан</span>
                    </div>
                    <p className="text-[13px] leading-[1.5] text-t-2">
                        Статус — форма и цвет разом, а не только цвет: читается
                        и при дальтонизме.
                    </p>
                </Demo>
            </Grid>
        </>
    );
}

/* ── галочка и раскрытие ── */

function Choice() {
    return (
        <>
            <H2>Галочка и раскрывающийся блок</H2>
            <Lead>
                <Code>{'<Checkbox>'}</Code>: ниша в покое, выступ отмеченная.
                Строка-выбор — <Code>{'<label className="ds-opt">'}</Code>,
                подкрашивается целиком. <Code>{'<Disclosure>'}</Code>: тихая
                строка, уголок переворачивается.
            </Lead>
            <Grid cols={2}>
                <Demo cap="Галочка" className="justify-start">
                    <div className="flex flex-wrap items-center gap-4">
                        <Checkbox aria-label="Покой" />
                        <Checkbox aria-label="Отмечена" defaultChecked />
                        <Checkbox
                            aria-label="В фокусе"
                            className="ds-check--focus"
                        />
                        <Checkbox aria-label="Недоступна" disabled />
                        <Checkbox
                            aria-label="Один из нескольких"
                            shape="round"
                            defaultChecked
                        />
                        <span className="text-[12.5px] text-t-2">
                            покой · отмечена · фокус · недоступна · круглая
                        </span>
                    </div>
                    <label className="ds-opt">
                        <Checkbox />
                        <span>
                            <p className="ds-opt-t">
                                Сохранить данные в профиль
                            </p>
                            <p className="ds-opt-s">
                                Нажмите — строка подкрасится целиком.
                            </p>
                        </span>
                    </label>
                    <label className="ds-opt">
                        <Checkbox defaultChecked />
                        <span>
                            <p className="ds-opt-t">
                                Я принимаю условия продажи
                            </p>
                            <p className="ds-opt-s">
                                Отмеченная строка: на 390 одна коробка 22 × 22
                                не читается как <b>принятое решение</b>.
                            </p>
                        </span>
                    </label>
                </Demo>
                <Demo cap="Раскрытие" className="justify-start gap-3.5">
                    <div className="glass px-[22px] py-5">
                        <p className="text-[13px] text-t-2">
                            Содержимое, к которому блок приделан снизу
                        </p>
                        <Disclosure>
                            <DisclosureTrigger label="Мои данные" />
                            <DisclosurePanel>
                                <p className="mt-[18px] text-[13px] text-t-2">
                                    Раскрытое содержимое
                                </p>
                            </DisclosurePanel>
                        </Disclosure>
                    </div>
                    <div className="glass px-[22px] py-5">
                        <p className="text-[13px] text-t-2">
                            Внутри пусто — блок зовёт
                        </p>
                        <Disclosure>
                            <DisclosureTrigger
                                call
                                label="Заполнить данные для доставки"
                                sub="Чтобы в следующий раз не набирать их заново"
                            />
                            <DisclosurePanel>
                                <p className="mt-[18px] text-[13px] text-t-2">
                                    Здесь будут поля
                                </p>
                            </DisclosurePanel>
                        </Disclosure>
                    </div>
                </Demo>
            </Grid>
        </>
    );
}

/* ── вкладки ── */

function TabsSection() {
    return (
        <>
            <H2>Вкладки-таблетки</H2>
            <Lead>
                <Code>{'<Tabs>'}</Code>: полоса-ниша, выбранная вкладка —
                выступ. Высота вкладки 46.
            </Lead>
            <Demo cap="Вкладки" className="justify-start">
                <Tabs defaultValue="fav" className="w-full max-w-[560px]">
                    <TabsList>
                        <TabsTrigger value="fav">Избранное</TabsTrigger>
                        <TabsTrigger value="cart">Корзина</TabsTrigger>
                        <TabsTrigger value="orders">Заказы</TabsTrigger>
                    </TabsList>
                    <TabsContent value="fav" className="mt-4 text-sm text-t-2">
                        Три вещи в избранном.
                    </TabsContent>
                    <TabsContent value="cart" className="mt-4 text-sm text-t-2">
                        Корзина пуста.
                    </TabsContent>
                    <TabsContent
                        value="orders"
                        className="mt-4 text-sm text-t-2"
                    >
                        Заказов пока нет.
                    </TabsContent>
                </Tabs>
            </Demo>
        </>
    );
}

/* ── окно и шторка ── */

function Overlays() {
    return (
        <>
            <H2>Окно и шторка</H2>
            <Lead>
                <Code>{'<Dialog>'}</Code> — одно стекло blur 40 поверх{' '}
                <Code>--dim</Code>, ширина 420, скругление <Code>--r-2xl</Code>;
                всё внутри — ниши. <Code>{'<Sheet>'}</Code> — то же стекло, во
                всю ширину ниже 640 и 448 выше; строки внутри — ниши.
            </Lead>
            <Demo cap="Откройте" className="items-start">
                <div className="flex flex-wrap gap-3">
                    <Dialog>
                        <DialogTrigger asChild>
                            <Button>Открыть окно</Button>
                        </DialogTrigger>
                        <DialogContent>
                            <DialogHeader className="text-center sm:text-center">
                                <DialogTitle className="font-jane text-[27px] uppercase leading-[1.1] tracking-[0.1em]">
                                    Вход
                                </DialogTitle>
                                <DialogDescription>
                                    Чтобы сохранить избранное и следить за
                                    заказами.
                                </DialogDescription>
                            </DialogHeader>
                            <Tabs defaultValue="in">
                                <TabsList>
                                    <TabsTrigger value="in">Вход</TabsTrigger>
                                    <TabsTrigger value="up">
                                        Регистрация
                                    </TabsTrigger>
                                </TabsList>
                            </Tabs>
                            <label className="ds-field">
                                <span className="ds-label">Почта</span>
                                <Input
                                    type="email"
                                    placeholder="jane@example.com"
                                />
                            </label>
                            <label className="ds-field">
                                <span className="ds-label">Пароль</span>
                                <Input type="password" placeholder="••••••••" />
                            </label>
                            <Button size="cta">Войти</Button>
                        </DialogContent>
                    </Dialog>
                    <Sheet>
                        <SheetTrigger asChild>
                            <Button variant="outline">Открыть шторку</Button>
                        </SheetTrigger>
                        <SheetContent className="flex flex-col">
                            <SheetHeader className="border-b border-well-line pb-4 text-left">
                                <SheetTitle className="font-jane text-[21px] uppercase tracking-[0.08em]">
                                    Корзина
                                </SheetTitle>
                            </SheetHeader>
                            <div className="flex flex-1 flex-col gap-3 py-5">
                                {[
                                    'Longsleeve «Il Mio Mondo» 2',
                                    'Tote Bag «Mare»',
                                ].map(name => (
                                    <div
                                        key={name}
                                        className="niche flex items-center justify-between gap-3 rounded-xl p-3 text-sm"
                                    >
                                        <span>{name}</span>
                                        <button
                                            type="button"
                                            className="ds-tlink"
                                        >
                                            Убрать
                                        </button>
                                    </div>
                                ))}
                            </div>
                            <div className="flex flex-col gap-3.5 border-t border-well-line pt-[18px]">
                                <div className="num flex justify-between text-xl font-bold">
                                    <span>Итого</span>
                                    <span>255 €</span>
                                </div>
                                <Button size="cta">Оформить заказ</Button>
                            </div>
                        </SheetContent>
                    </Sheet>
                </div>
            </Demo>
        </>
    );
}

/* ── тосты ── */

function Toasts() {
    const kinds = [
        [
            'ok',
            CircleCheck,
            'Добавлено в корзину',
            'Longsleeve «Il Mio Mondo» 2',
        ],
        [
            'err',
            CircleAlert,
            'Не удалось сохранить',
            'Проверьте соединение и повторите',
        ],
        [
            'warn',
            TriangleAlert,
            'Вещь забронирована',
            'Бронь держится 30 минут',
        ],
        [
            'info',
            X,
            'Убрали из корзины',
            'Нейтрально: человек сам нажал «убрать»',
        ],
    ] as const;

    return (
        <>
            <H2>Тост</H2>
            <Lead>
                Стеклянная панель со скруглением плашки; вид сообщения говорит
                цвет значка, а не заливка. Сверху по центру, как в коде.
            </Lead>
            <Demo cap="Четыре вида" className="justify-start">
                <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                    {kinds.map(([kind, Icon, title, sub]) => (
                        <div
                            key={kind}
                            className={`glass ds-toast ds-toast--${kind}`}
                        >
                            <Icon className="ds-toast-ico size-[18px]" />
                            <div className="ds-toast-b">
                                <span className="ds-toast-t">{title}</span>
                                <span className="ds-toast-s">{sub}</span>
                            </div>
                        </div>
                    ))}
                </div>
                <div className="flex flex-wrap gap-3">
                    <Button
                        variant="outline"
                        onClick={() =>
                            toast.success('Добавлено в корзину', {
                                description: 'Longsleeve «Il Mio Mondo» 2',
                            })
                        }
                    >
                        Показать: успех
                    </Button>
                    <Button
                        variant="outline"
                        onClick={() => toast.error('Не удалось сохранить')}
                    >
                        Показать: ошибка
                    </Button>
                </div>
            </Demo>
        </>
    );
}

/* ── отступы ── */

function Spacing() {
    return (
        <>
            <H2>Шаг отступов</H2>
            <Demo cap="8 · 12 · 16 · 24 · 32 · 48 · 80" className="justify-end">
                <div className="flex items-end gap-2.5">
                    {[8, 12, 16, 24, 32, 48, 80].map(h => (
                        <div key={h} className="text-center">
                            <div
                                className="w-[34px] rounded-[3px] bg-acc/45"
                                style={{ height: h }}
                            />
                            <span className="mt-1.5 block text-[11px] text-t-3">
                                {h}
                            </span>
                        </div>
                    ))}
                </div>
            </Demo>
        </>
    );
}
