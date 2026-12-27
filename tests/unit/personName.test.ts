import { expect, test } from "vitest"
import { personName } from "@/lib/domain/personName"

// A loja salva o contato com o bairro junto do nome: no cupom, o bairro só vale no endereço.
test.each([
  ["Jorja Costa Lúcia", "Lúcia"],
  ["Res. Jorja Costa I - Lúcia", "Lúcia"],
  ["Lúcia Jorja Costa", "Lúcia"],
  ["Lúcia (Jorja Costa)", "Lúcia"],
  ["Centro Maria Souza", "Maria Souza"],
  ["Jd. das Flores Ana 🥟", "Ana 🥟"],
  ["Jardim do Bosque II Dona Cida", "Dona Cida"],
  ["SAO JOSE João", "João"],
  ["Jorja Costa", null],
  ["Residencial Vitória", null],
  // Sem bairro da lista, o nome fica inteiro: melhor sobrar uma palavra que perder a pessoa.
  ["Lúcia", "Lúcia"],
  ["Maria Souza", "Maria Souza"],
  ["Bairro Novo Lúcia", "Bairro Novo Lúcia"],
  // Bairro que também é nome ou sobrenome só sai com "Jardim", "Residencial"... na frente.
  ["Vitória Souza", "Vitória Souza"],
  ["Ana Figueiredo", "Ana Figueiredo"],
  ["Jardim Figueiredo Ana", "Ana"],
  ["João Costa", "João Costa"],
  ["Ana Maria Santa Rita", "Ana Maria Santa Rita"],
  ["  ", null],
  [null, null],
])("%j vira %j", (contact, name) => expect(personName(contact)).toBe(name))
