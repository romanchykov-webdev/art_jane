-- Роль пользователя (задача 34, шаг К7): покупатель или владелец. Панель
-- `/[locale]/panel` открывается только с ролью ADMIN; выдаёт её скрипт
-- `npm run admin:grant -- <почта>`, снимает `admin:revoke`.
--
-- Все существующие учётные записи получают CUSTOMER значением по
-- умолчанию: владельцу роль выдаётся отдельно, скриптом, после миграции.

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('CUSTOMER', 'ADMIN');

-- AlterTable
ALTER TABLE "user" ADD COLUMN "role" "UserRole" NOT NULL DEFAULT 'CUSTOMER';
