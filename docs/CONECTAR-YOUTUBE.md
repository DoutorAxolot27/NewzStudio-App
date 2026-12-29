# Conectar ao YouTube

O Google pede que todo aplicativo que envia vídeos se identifique com uma credencial. Enquanto o NewzStudio não tiver uma oficial, você cria a sua. É de graça, leva uns 10 minutos e só precisa ser feito uma vez, mesmo com vários canais.

O site do Google muda de vez em quando. Se um nome estiver diferente, procure o parecido.

## 1. Criar o projeto

1. Entre em [console.cloud.google.com](https://console.cloud.google.com/) com a conta que vai ser dona do projeto. Não precisa ser a mesma do canal.
2. No alto da página, clique no seletor de projetos e em **Novo projeto**. Dê qualquer nome, como "Meu NewzStudio". Um projeto que já exista também serve.
3. Abra a [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com), confira o projeto no alto e clique em **Ativar**.

## 2. Preencher os dados do app

1. Abra o [Google Auth Platform](https://console.cloud.google.com/auth/overview) e comece a configuração.
2. Preencha o nome do app e o seu e-mail. Em público, escolha **Externo**.
3. Não envie logotipo: com ele, o Google passa a exigir verificação.
4. Em [Público-alvo](https://console.cloud.google.com/auth/audience), desça até **Usuários de teste**, clique em **Add users**, coloque o e-mail da conta de cada canal e salve.

Sem o item 4, o Google mostra "Acesso bloqueado".

## 3. Baixar a credencial

1. Em [Clientes](https://console.cloud.google.com/auth/clients), crie um cliente OAuth.
2. Em tipo, escolha **App para computador**. O tipo "Aplicativo da Web" não serve.
3. Baixe o arquivo JSON antes de fechar a janela.

Esse arquivo funciona como uma senha. Não mande para ninguém nem coloque no GitHub.

## 4. Usar no NewzStudio

1. No aplicativo, clique em **Conectar canal** e em **Escolher o arquivo**.
2. Clique em **Abrir a página do Google**. O navegador abre para você entrar e escolher o canal.
3. Vai aparecer "O Google não verificou este app". É esperado, porque a credencial é sua: confira se o e-mail mostrado é o de quem a criou. Clique em **Avançado** e em **Acessar (não seguro)**, ou em **Continuar**.
4. Marque **todas as permissões** e confirme. São três: enviar vídeos, ver a conta e gerenciar a conta.
5. Volte ao NewzStudio. Repita o passo 2 para cada canal.

Em Canais, apareceu "falta uma permissão"? Abra o canal, clique em **Conectar de novo** e marque todas. Canais conectados antes da versão 0.2.4 podem mostrar isso, e continuam enviando normalmente.

Depois disso, pode apagar o arquivo JSON: a credencial fica no cofre de senhas do Windows.

## Por que o login vence a cada 7 dias

É uma regra do Google para projetos em teste. Quando vencer, clique em **Conectar de novo**, em Canais. Nada do que está no aplicativo se perde.

Para o login durar, o projeto precisa ser publicado, com o botão **Publicar app**, em Público-alvo. O Google só libera o botão com a página de **Branding** completa, e [exige de todo app publicado](https://support.google.com/cloud/answer/15549049?hl=pt-BR) os links de uma página inicial, de uma política de privacidade e dos termos de serviço, todos públicos.

## Se algo der errado

| Mensagem | O que fazer |
|---|---|
| "A YouTube Data API v3 está desativada" | Faça o item 3 da parte 1 e espere alguns minutos |
| "Acesso bloqueado" e "Erro 403: access_denied", no navegador | Falta o seu e-mail em **Usuários de teste** (item 4 da parte 2) |
| "Esta credencial é do tipo Aplicativo da Web" | Crie outra, do tipo App para computador |
| "Faltou uma permissão" | Conecte de novo com todas as caixas marcadas |
| "Esta conta do Google não tem um canal no YouTube" | Crie o canal no YouTube ou escolha outra conta |
| "A autorização deste canal venceu" | Clique em **Conectar de novo**, em Canais. Acontece toda semana enquanto o projeto está em teste |
| "O limite diário de envios do aplicativo acabou" | Espere até a madrugada. São 100 envios por dia em cada projeto |

Vídeos com mais de 15 minutos e thumbnails próprias exigem telefone confirmado em [youtube.com/verify](https://www.youtube.com/verify).
