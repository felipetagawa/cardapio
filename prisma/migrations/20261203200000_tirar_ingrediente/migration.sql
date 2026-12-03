-- Tirar ingrediente: lista de ingredientes do produto e o que cada item do pedido vai sem.
ALTER TABLE "Product" ADD COLUMN "ingredients" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "OrderItem" ADD COLUMN "removals" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Especiais e Gourmet: ingredientes a partir da descrição, com a mesma regra de
-- lib/domain/removals.ts (ingredientsFromDescription):
-- "Presunto, mussarela, bacon e orégano." → {Presunto,Mussarela,Bacon,Orégano}
UPDATE "Product" p
SET "ingredients" = COALESCE((
  SELECT array_agg(upper(left(part, 1)) || substr(part, 2) ORDER BY ord)
  FROM (
    SELECT regexp_replace(trim(piece), '\s+', ' ', 'g') AS part, ord
    FROM unnest(string_to_array(
      regexp_replace(regexp_replace(trim(p."description"), '\.$', ''), '\s+e\s+([^,]+)$', ', \1'),
      ','
    )) WITH ORDINALITY AS u(piece, ord)
  ) parts
  WHERE part <> ''
), ARRAY[]::TEXT[])
FROM "Category" c
WHERE c."id" = p."categoryId"
  AND c."slug" IN ('especial', 'gourmet')
  AND p."description" IS NOT NULL
  AND trim(p."description") <> '';
