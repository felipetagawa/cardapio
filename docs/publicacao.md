# Colocar o cardápio no ar

Faça na ordem. Não mande para ninguém as senhas e chaves abaixo.

## 1. Banco de dados (Neon, grátis)
1. Entre em neon.tech e crie uma conta grátis.
2. Clique em **Create project**. Nome: `cardapio`. Região: **São Paulo** (se não aparecer, escolha a mais próxima).
3. Na tela do projeto, clique em **Connect**.
4. Copie o endereço com a opção **Pooled connection** ligada. Esse é o `DATABASE_URL`.
5. Desligue a opção **Pooled connection** e copie de novo. Esse é o `DIRECT_URL`.

## 2. Variáveis na Vercel
Em Vercel: projeto → **Settings** → **Environment Variables**. Crie estas, uma por uma:

6. `DATABASE_URL` = o endereço "pooled" do passo 4.
7. `DIRECT_URL` = o endereço "direct" do passo 5.
8. `ADMIN_PASSWORD` = a senha do painel. Mínimo 8 caracteres; prefira uma frase longa.
9. `SESSION_SECRET` = um texto secreto com pelo menos 32 caracteres. Para gerar, abra o Terminal e digite `openssl rand -base64 32`; copie o resultado.
10. `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` = a chave do Google (passo 12).
11. **Apague** `NEXT_PUBLIC_ADMIN_PASSWORD`, se existir. Ela deixaria a senha visível para qualquer pessoa.

Depois de criar tudo, faça um novo deploy (**Deployments** → os três pontinhos → **Redeploy**). Na primeira vez o banco é preparado sozinho.

## 3. Google Maps
12. No Google Cloud, abra o projeto da chave e ative o **faturamento** (billing). Sem isso o mapa e as sugestões de endereço não funcionam. O Google dá crédito mensal grátis, que costuma cobrir um uso pequeno.
13. Em **APIs e serviços** → **Credenciais** → sua chave → **Restrições de aplicativo** → **Sites**. Adicione o endereço do seu site (por exemplo `https://seusite.vercel.app/*`) e salve.

## 4. Primeiro acesso ao painel
14. No celular ou computador principal, abra `seusite.vercel.app/admin`.
15. Dê um nome ao aparelho (ex.: "Celular do Felipe"), digite a senha do painel (`ADMIN_PASSWORD`) e toque em **Liberar este aparelho**.
16. Para liberar outro celular: no aparelho já liberado vá em **Mais** → **Aparelhos** e gere um código de 6 números. No celular novo, abra `/admin` e digite o código. O código vale pouco tempo e só uma vez.

## 5. Painel na tela do iPhone
17. No Safari, abra `/admin` já liberado.
18. Toque em **Compartilhar** → **Adicionar à Tela de Início**.
19. O ícone da tela inicial é um aparelho separado: ele pede o próprio código. Gere um novo em **Mais** → **Aparelhos** e digite nele.

## 6. Se perder o acesso (chave de emergência)
20. Se todos os aparelhos forem perdidos, na Vercel crie a variável `ALLOW_PASSWORD_LOGIN` = `1` e faça um novo deploy.
21. Entre em `/admin` com a senha do painel e libere o aparelho.
22. Depois **apague** `ALLOW_PASSWORD_LOGIN` e faça outro deploy, para voltar ao normal.

Dúvida? Chame quem montou o sistema antes de mexer em algo que não está aqui.
