import { SignOutButton } from '@/components/shared/auth/sign-out-button';
import { ProfileDetails } from '@/components/shared/profile/profile-details';
import { UserAvatar } from '@/components/shared/user-avatar';
import { type StoredDetails } from '@/lib/validations/profile-details';

interface ProfileHeaderProps {
    user: {
        name: string;
        email: string;
        image: string | null;
    };
    /** Восемь полей доставки `User` — для плашки «Мои данные». */
    details: StoredDetails;
}

/**
 * Шапка профиля (листы `b35`, `b38`, `.ud-head`) — единственное стекло на
 * экране: вкладки, строки и пустые состояния ниже — ниши. Колонкой: сверху
 * строка — аватар, имя заглавными, почта приглушена до третьего уровня
 * текста, справа «Выйти»; под ней плашка «Мои данные». На телефоне строка
 * встаёт столбиком по центру, кнопка — во всю ширину.
 *
 * В шапке — `name` учётной записи («кто я здесь»); имя и фамилия в плашке
 * — «на чьё имя посылка». Это не всегда одно и то же (`b38`).
 */
export function ProfileHeader({ user, details }: ProfileHeaderProps) {
    return (
        <div
            data-testid="profile-header"
            className="glass mb-8 flex flex-col rounded-[28px] p-6 md:mb-12 md:rounded-[32px] md:p-8"
        >
            <div className="flex flex-col items-center gap-5 text-center md:flex-row md:justify-between md:gap-6 md:text-left">
                <div className="flex min-w-0 flex-col items-center gap-4 md:flex-row md:gap-6">
                    <UserAvatar src={user.image} alt={user.name} />
                    <div className="min-w-0">
                        <h1 className="mb-1.25 font-jane text-[22px] tracking-[0.12em] break-words text-t-1 uppercase md:text-[30px]">
                            {user.name}
                        </h1>
                        <p className="text-[15px] break-all text-t-3">
                            {user.email}
                        </p>
                    </div>
                </div>
                <SignOutButton className="max-md:w-full" />
            </div>
            <ProfileDetails details={details} email={user.email} />
        </div>
    );
}
