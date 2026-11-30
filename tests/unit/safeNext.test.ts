import { expect, test } from "vitest"
import { safeNextPath } from "@/lib/auth/safeNext"
const origin = "https://site.test"
test.each([
  ["/admin/saida", "/admin/saida"],
  ["/admin/pedido/3?x=1", "/admin/pedido/3?x=1"],
  [null, "/admin"],
  ["", "/admin"],
  ["//evil.com", "/admin"],
  ["/\\evil.com", "/admin"],
  ["/\t/evil.com", "/admin"],
  ["https://evil.com/admin", "/admin"],
  ["/login", "/admin"],
  ["/administrator", "/admin"],
])("%j → %s", (next, out) => expect(safeNextPath(next, origin)).toBe(out))
