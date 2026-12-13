'use client';

import { MotionConfig } from 'framer-motion';

/**
 * Уважение к системной настройке «уменьшить движение» для framer-motion:
 * `reducedMotion="user"` снимает анимации сдвига, масштаба и раскладки во
 * всех `motion`-компонентах ниже, оставляя плавную смену прозрачности.
 * CSS-анимации и переходы снимает правило в `globals.css`.
 */
export function MotionProvider({ children }: { children: React.ReactNode }) {
    return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
