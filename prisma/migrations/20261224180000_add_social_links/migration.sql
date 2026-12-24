-- Ссылки на публикации о вещи (задача 38, шаг К7, лист `b41`): «Эта вещь
-- в соцсетях» в форме и строка «В соцсетях» на странице вещи.
--
-- `ProductSocialLink` — своя таблица «вещь — сеть — ссылка»: у вещи каждая
-- сеть не больше раза (уникальный индекс), `position` — порядок
-- добавления. Удаление вещи уносит её ссылки (`ON DELETE CASCADE`).
--
-- `Draft.socialLinks` — те же строки одним полем JSON: черновик хранит и
-- неверную ссылку, как её ввели; при публикации строки проверяются и
-- переносятся в таблицу.
--
-- Только добавление: код на `main` и `dev` ни таблицу, ни поле не читает,
-- у поля черновика есть значение по умолчанию — живому сайту миграция не
-- мешает (база одна на все окружения).

-- CreateEnum
CREATE TYPE "SocialNetwork" AS ENUM ('TIKTOK', 'INSTAGRAM', 'FACEBOOK', 'YOUTUBE');

-- AlterTable
ALTER TABLE "Draft" ADD COLUMN     "socialLinks" JSONB NOT NULL DEFAULT '[]';

-- CreateTable
CREATE TABLE "ProductSocialLink" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "network" "SocialNetwork" NOT NULL,
    "url" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "ProductSocialLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductSocialLink_productId_network_key" ON "ProductSocialLink"("productId", "network");

-- AddForeignKey
ALTER TABLE "ProductSocialLink" ADD CONSTRAINT "ProductSocialLink_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

