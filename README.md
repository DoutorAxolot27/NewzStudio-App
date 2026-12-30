# NewzStudio

Aplicativo de Windows para enviar e organizar vídeos de vários canais do YouTube. Solte o arquivo, confira o título e quem pode ver, e envie. Tudo fica no seu computador: não há servidor, conta própria nem anúncio.

Esta é a **versão 0.2.5**. O que vem depois está em [PLANO.md](PLANO.md), e as regras do produto em [NewzStudio-v0.2.md](NewzStudio-v0.2.md).

## Começar

1. [Baixe o instalador](https://github.com/DoutorAxolot27/NewzStudio-App/releases/latest), o arquivo que termina em `setup.exe`, e abra. Como ele não tem assinatura digital, o Windows pode mostrar um aviso.
2. Abra o aplicativo e clique em **Conectar canal**. Na primeira vez, ele pede uma credencial do Google, que você cria de graça: [passo a passo](docs/CONECTAR-YOUTUBE.md).
3. Solte o vídeo na janela, preencha o que faltar e clique em **Enviar**.

## O que já funciona

- **Publicar:** título, descrição, thumbnail, tags, categoria, idioma, agendamento e quem pode ver. Todo vídeo começa privado e nada sai sem uma confirmação.
- **Padrão do canal:** começo e fim do título, descrição, tags, horários e o que mais se repete já vêm prontos em cada vídeo novo, com um padrão para vídeos longos e outro para Shorts.
- **Shorts e vídeos longos** separados em abas. O aplicativo mede o arquivo e avisa quando ele não combina com o tipo escolhido.
- **Agendar com um clique** nos horários de costume, sem repetir o de outro vídeo do canal.
- **Playlists:** marque as que já existem no canal, e o vídeo entra nelas depois do envio.
- **Lixeira:** excluir um vídeo daqui pode ser desfeito por 30 dias. O arquivo e o que está no YouTube não mudam, e a lixeira mostra quais vídeos continuam lá.
- **Envio:** mostra o andamento, dá para pausar, continua de onde parou se a internet cair ou o aplicativo fechar, e confere o canal antes de cada vídeo.
- **Vários canais:** cada um com a foto que tem no YouTube, a própria autorização, cor e modelos de descrição.
- **Calendário:** os vídeos por mês ou semana, no horário do computador. Arraste para mudar de dia.
- **Visão geral:** os próximos vídeos, os atrasados e as tarefas. Com mais de um canal, mostra também as próximas quatro semanas de cada um.
- **Ideias:** um bloco de notas para os vídeos que você ainda vai gravar.
- **Busca**, **cópia de segurança diária**, exportação e importação.
- **Português e inglês:** o aplicativo começa no idioma do computador e troca em Configurações.
- Tema claro, escuro ou o do computador.

Atalhos: `Ctrl+K` busca, `Ctrl+N` cria um vídeo, `Esc` fecha a janela. Quem já usava o planejamento (roteiro, kanban e projetos) continua com ele: na Produção, `Alt+←` e `Alt+→` mudam a etapa do cartão selecionado.

## Limitações

- Enquanto não houver uma credencial oficial do NewzStudio, cada pessoa cria a sua no Google Cloud. São até 100 envios por dia, somando todos os canais.
- Mudar um vídeo que já foi enviado, criar playlists e ver estatísticas é no YouTube Studio. O aplicativo tem um botão que leva até lá.
- Tela final e cards também são no Studio: o YouTube não deixa nenhum aplicativo mexer neles. Depois do envio, o NewzStudio mostra os passos e abre a página do vídeo.
- O tipo Short é uma intenção sua. Quem decide é o YouTube, pelo formato e pela duração.
- O envio precisa do aplicativo aberto. O agendamento não: depois de confirmado, quem publica é o YouTube.
- A cópia diária é feita ao abrir. O que você criar depois só entra na do dia seguinte, ou em uma exportação.
- Só envia para o YouTube. TikTok, Instagram, Facebook e X estão no [plano](PLANO.md), com o que cada um permite.
- Só existe para Windows 10 e 11 de 64 bits. Mac e Linux estão no plano.
- O ícone é provisório.

## Seus dados

Ficam em `%APPDATA%\app.newzstudio.desktop`. O botão **Abrir pasta**, em Configurações, leva até lá. Desinstalar só apaga essa pasta se você marcar a opção.

- **Vídeos:** o aplicativo guarda só onde o arquivo está. Ele nunca copia, muda ou apaga o seu vídeo.
- **Autorizações:** ficam no cofre de senhas do Windows, fora do banco, das cópias e da exportação. Veja a [política de privacidade](docs/PRIVACIDADE.md).
- **Cópias:** ficam na subpasta `copias`, uma por dia e outra antes de restaurar ou importar. São mantidas as 10 mais recentes de cada tipo, e dá para apagar qualquer uma em Configurações. Elas protegem contra erros, não contra a perda do computador: para isso, exporte e guarde o arquivo em outro lugar.
- **Exportar e importar:** um arquivo JSON com textos, datas e canais. Importar troca os dados atuais, depois de conferir o arquivo inteiro, e pede para conectar os canais de novo.
- **Banco com defeito:** se o banco não abrir, o aplicativo explica o motivo e oferece as cópias. Ao restaurar, o arquivo com defeito é guardado como `newzstudio-com-defeito-1.db`.

Para usar outra pasta, defina a variável de ambiente `NEWZSTUDIO_DATA_DIR`.

## Desenvolver

| Ferramenta | Versão |
|---|---|
| Node.js | 22.12 ou mais nova |
| Rust | estável, alvo `x86_64-pc-windows-msvc` ([rustup.rs](https://rustup.rs)) |
| Visual Studio Build Tools 2022 | carga "Desenvolvimento para desktop com C++" |
| WebView2 | já vem no Windows 11 |

```powershell
npm ci                 # instala as dependências
npm run tauri dev      # abre em modo de desenvolvimento
npm test               # testes da interface
npm run test:rust      # testes do backend, com um YouTube falso local
npm run app            # gera só o .exe, em src-tauri\target\release
npm run abrir          # troca o programa instalado pelo recém-compilado e abre, sem instalador
npm run instalador     # gera também o instalador, em src-tauri\target\release\bundle\nsis
npm run test:e2e       # testa o .exe de verdade (feche o NewzStudio antes)
```

Para distribuir, use sempre `npm run app` ou `npm run instalador`, e não `tauri build` direto: eles tiram do executável os caminhos do computador que compilou e conferem se não sobrou nenhum. O instalador baixa o NSIS na primeira vez.

O site do projeto é a pasta `docs`, publicada pelo GitHub Pages.

Uma credencial própria pode ser embutida na compilação com `NEWZSTUDIO_GOOGLE_CLIENT_ID` e `NEWZSTUDIO_GOOGLE_CLIENT_SECRET`. Sem elas, o aplicativo pede a de quem usa.

## Quem faz

O NewzStudio faz parte do [Newz Creator](https://emgngroup.com/newz-creator/), do EMGN Studio, junto com o [NewzEditor](https://github.com/DoutorAxolot27/NewzEditor). A [EMGN](https://emgngroup.com/) também é a casa da [APSO Studio](https://emgngroup.com/apso/).
