-- Черновики вещей (задача 37, шаг К7, лист `b42`): своя таблица, а не
-- статус вещи — черновик не может попасть в запрос витрины. Все поля
-- необязательны: черновик сохраняется в любом виде.
--
-- `id` — тот же, что получит вещь при публикации (папка фото
-- `shop/<id>/` не переезжает). Категория — связь с `ON DELETE SET NULL`:
-- удаление категории черновики не держат и не ломают. `categoryName` —
-- новая категория, заведённая в форме: создаётся при публикации.
--
-- Таблица только добавляется: код на `main` и `dev` её не читает, живому
-- сайту миграция не мешает (база одна на все окружения).

-- CreateTable
CREATE TABLE "Draft" (
    "id" TEXT NOT NULL,
    "title" TEXT,
    "description" TEXT,
    "price" INTEGER,
    "size" TEXT,
    "materials" TEXT,
    "categoryId" TEXT,
    "categoryName" TEXT,
    "thumbnailFront" TEXT,
    "thumbnailBack" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Draft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Draft_categoryId_idx" ON "Draft"("categoryId");

-- CreateIndex
CREATE INDEX "Draft_createdAt_idx" ON "Draft"("createdAt");

-- AddForeignKey
ALTER TABLE "Draft" ADD CONSTRAINT "Draft_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

