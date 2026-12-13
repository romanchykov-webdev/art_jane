'use client';

import { Button as ButtonPrimitive } from '@base-ui/react/button';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

/**
 * Кнопка по строгому стандарту листа «Дизайн-система» (b0): классы
 * `.ds-btn*` из `globals.css`.
 *
 * Варианты — по b0:
 * - `default` — основная, залитая акцентом (`.ds-btn--primary`);
 * - `outline` — вторичная, обводкой (`.ds-btn--ghost` на борде). Цвет
 *   текста при наведении задан утилитой `hover:text-t-1`, а не в
 *   `.ds-btn--ghost`: правило слоя `components` проигрывает любому цвету,
 *   который вызов ставит сам (`text-white`), и белый текст оставался на
 *   белом фоне наведения. Вызов, у которого и фон при наведении свой,
 *   задаёт и свой `hover:text-*` — `cn` оставит последний;
 * - `danger` — опасная, красная (`.ds-btn--danger`);
 * - `destructive`, `secondary`, `ghost` и `link` — на b0 их нет, оставлены
 *   для старых экранов. `destructive` — прежняя бледно-красная заливка: ею
 *   нарисованы «В корзину» и «В избранное» в карточке и на странице вещи,
 *   и сплошной красный `danger` сделал бы покупку похожей на удаление.
 *   При переделке экранов (К3–К7) эти вызовы переходят на варианты b0.
 *   Действие в строке списка — не `link`, а `.ds-tlink`.
 *
 * Размеры — по b0: `default` 44, `cta` 56 (главная: во всю ширину,
 * заглавными, одна на экран или окно), `icon` и `icon-cta` — квадраты
 * 44 и 56 для кнопки-значка рядом с обычной или главной.
 * `xs`, `sm`, `lg` и `icon-xs/sm/lg` стандарту не отвечают: это прежние
 * размеры, которыми ещё пользуются старые экраны; при переделке экранов
 * (К3–К7) вызовы переходят на 44 и 56, и эти размеры удаляются.
 */
const buttonVariants = cva(
    "ds-btn group/button select-none bg-clip-padding active:not-aria-[haspopup]:translate-y-px [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    {
        variants: {
            variant: {
                default: 'ds-btn--primary',
                outline: 'ds-btn--ghost hover:text-t-1',
                danger: 'ds-btn--danger',
                destructive:
                    'bg-danger-soft text-danger hover:bg-danger/20 disabled:opacity-50',
                secondary:
                    'bg-secondary text-secondary-foreground hover:bg-well-line disabled:opacity-50',
                ghost: 'bg-transparent text-t-1 hover:bg-well disabled:opacity-50',
                link: 'h-auto bg-transparent px-0 text-acc-text underline-offset-4 hover:underline',
            },
            size: {
                default: '',
                cta: 'ds-btn--cta font-jane',
                icon: 'ds-btn--sq',
                'icon-cta': 'ds-btn--cta ds-btn--sq',
                // ── прежние размеры, не по стандарту b0 ──
                xs: "h-6 gap-1 px-2.5 text-xs [&_svg:not([class*='size-'])]:size-3",
                sm: 'h-8 gap-1 px-3',
                lg: 'h-10 gap-1.5 px-4',
                'icon-xs': "size-6 p-0 [&_svg:not([class*='size-'])]:size-3",
                'icon-sm': 'size-8 p-0',
                'icon-lg': 'size-10 p-0',
            },
        },
        defaultVariants: {
            variant: 'default',
            size: 'default',
        },
    }
);

function Button({
    className,
    variant = 'default',
    size = 'default',
    ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
    return (
        <ButtonPrimitive
            data-slot="button"
            className={cn(buttonVariants({ variant, size, className }))}
            {...props}
        />
    );
}

export { Button, buttonVariants };
