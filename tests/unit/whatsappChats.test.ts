import { expect, test } from "vitest"
import { seedCatalogFixture } from "../fixtures/seedCatalogFixture"
import { CHATS } from "../fixtures/whatsappChats"
import { mismatches, runChat, toRaw } from "../fixtures/whatsappRun"

const catalog = await seedCatalogFixture()

test.each(CHATS)("$name", (chat) => {
  expect(mismatches(runChat(chat, toRaw(chat.reading, catalog), catalog), chat.expected, catalog)).toEqual([])
})
