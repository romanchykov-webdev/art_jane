import type { SVGProps } from 'react';

/**
 * Значки подвала карточки панели — контуры с листа `b40` как есть: у
 * lucide нет перечёркнутого «360°», а сердце на листе своё.
 */

type IconProps = SVGProps<SVGSVGElement>;

const base = {
    width: 13,
    height: 13,
    viewBox: '0 0 24 24',
    stroke: 'currentColor',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
} as const;

const HEART =
    'M12 20.5l-1.4-1.3C5.6 14.9 3 12.6 3 9.6 3 7.1 4.9 5.2 7.3 5.2c1.4 0 2.7.6 3.6 1.7l1.1 1.3 1.1-1.3a4.7 4.7 0 0 1 3.6-1.7c2.4 0 4.3 1.9 4.3 4.4 0 3-2.6 5.3-7.6 9.6z';

/** Сердце: залитое, когда есть число, контур — на нуле. */
export function HeartIcon({
    filled,
    ...props
}: IconProps & { filled: boolean }) {
    return (
        <svg
            {...base}
            fill={filled ? 'currentColor' : 'none'}
            strokeWidth={filled ? 1.6 : 1.8}
            {...props}
        >
            <path d={HEART} />
        </svg>
    );
}

export function CartIcon(props: IconProps) {
    return (
        <svg {...base} fill="none" strokeWidth={1.8} {...props}>
            <circle cx="9" cy="20" r="1.4" />
            <circle cx="18" cy="20" r="1.4" />
            <path d="M2 3h2.2l2.3 11.2a2 2 0 0 0 2 1.6h8.6a2 2 0 0 0 2-1.6L21 7H5.4" />
        </svg>
    );
}

/** Вращение 360°; `off` — перечёркнуто: съёмки нет. */
export function SpinIcon({ off, ...props }: IconProps & { off: boolean }) {
    return (
        <svg {...base} fill="none" strokeWidth={1.8} {...props}>
            <path d="M21 12a9 9 0 1 1-2.6-6.4" />
            <path d="M21 3v5h-5" />
            {off && <path d="M4 20 20 4" />}
        </svg>
    );
}

export function CalendarIcon(props: IconProps) {
    return (
        <svg {...base} fill="none" strokeWidth={1.8} {...props}>
            <rect x="3" y="5" width="18" height="16" rx="2.4" />
            <path d="M8 3v4M16 3v4M3 11h18" />
        </svg>
    );
}
