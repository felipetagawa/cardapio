-- Acréscimos fora do cardápio impresso: só no painel (showInLink = false).
-- Os que já existem continuam aparecendo no link do cliente.
ALTER TABLE "Extra" ADD COLUMN "showInLink" BOOLEAN NOT NULL DEFAULT true;

-- Ingredientes da casa que podem ir a mais nos salgados (vale também para Especiais e Gourmet).
INSERT INTO "Extra" ("name", "price", "categoryId", "showInLink")
SELECT v.name, v.price, c."id", false
FROM (VALUES
  (1, 'Carne moída', 5::float8),
  (2, 'Carne desfiada', 5),
  (3, 'Frango', 5),
  (4, 'Calabresa', 5),
  (5, 'Palmito', 5),
  (6, 'Tomate', 3),
  (7, 'Cebola', 3),
  (8, 'Azeitona', 3),
  (9, 'Orégano', 1)
) AS v(ord, name, price)
JOIN "Category" c ON c."slug" = 'salgados'
WHERE NOT EXISTS (SELECT 1 FROM "Extra" e WHERE e."categoryId" = c."id" AND lower(e."name") = lower(v.name))
ORDER BY v.ord;

-- Doces têm a própria lista: só canela.
INSERT INTO "Extra" ("name", "price", "categoryId", "showInLink")
SELECT 'Canela', 1, c."id", false
FROM "Category" c
WHERE c."slug" = 'doce'
  AND NOT EXISTS (SELECT 1 FROM "Extra" e WHERE e."categoryId" = c."id" AND lower(e."name") = 'canela');
