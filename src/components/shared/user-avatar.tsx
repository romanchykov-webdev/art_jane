import { User as UserIcon } from 'lucide-react';
import Image from 'next/image';

import { cn } from '@/lib/utils';

interface UserAvatarProps {
    src?: string | null;
    alt: string;
    className?: string;
}

/**
 * Аватар в шапке профиля (лист `b35`, `.pf-ava`): круг 80 на янтарной
 * подложке. Со снимком — снимок; без снимка — значок человека.
 *
 * Скелета загрузки здесь нет нарочно: профиль отрисовывается на сервере
 * вместе с данными, ждать нечего. Прежний `isLoading={!user.image}`
 * показывал вечный серый круг всем, кто вошёл почтой (задача 30,
 * сценарий 2). `data-avatar` — для теста.
 */
export function UserAvatar({ src, alt, className }: UserAvatarProps) {
    return (
        <span
            data-testid="profile-avatar"
            data-avatar={src ? 'image' : 'icon'}
            className={cn(
                'inline-flex size-20 flex-none items-center justify-center overflow-hidden rounded-pill border border-acc/34 bg-acc/20 text-acc-text',
                className
            )}
        >
            {src ? (
                <Image
                    src={src}
                    alt={alt}
                    width={80}
                    height={80}
                    className="size-full object-cover"
                />
            ) : (
                <UserIcon
                    className="size-10"
                    strokeWidth={1.7}
                    aria-hidden="true"
                />
            )}
        </span>
    );
}
