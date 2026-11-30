import { expect, test } from "vitest"
import { isProtected } from "@/lib/auth/protect"
test.each([
  ["/admin", "GET", "page"],
  ["/admin/saida", "GET", "page"],
  ["/api/admin/queue", "GET", "api"],
  ["/api/products/3", "DELETE", "api"],
  ["/api/products", "GET", null],
  ["/api/orders", "POST", null],
  ["/login", "GET", null],
  ["/api/login", "POST", null],
  ["/", "GET", null],
])("%s %s → %s", (path, method, out) => expect(isProtected(path, method)).toBe(out))
