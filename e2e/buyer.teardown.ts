import { expect, test as teardown } from '@playwright/test';

import { countTestUsers, deleteTestUsers } from './buyer-db';

/** Уборка после проекта `buyer`: тестовых покупателей в базе не остаётся. */
teardown('удаление тестовых покупателей', async () => {
    await deleteTestUsers();
    expect(await countTestUsers()).toBe(0);
});
