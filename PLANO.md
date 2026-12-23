# Plano do NewzStudio

Situação em 22/12/2026: as fases 0.1, 0.1.1 e 0.2 estão prontas. Este arquivo detalha o que vem depois. As regras do produto estão em [NewzStudio-v0.2.md](NewzStudio-v0.2.md); se os dois discordarem, vale a especificação.

| Fase | O que você ganha |
|---|---|
| 0.1 e 0.1.1 (prontas) | Planejar, calendário, busca e cópias de segurança |
| **0.2 (pronta)** | Enviar vídeos ao YouTube, app limpo e instalador de Windows |
| 0.3 (próxima) | Um vídeo para várias plataformas, começando pelo TikTok |
| 0.4 | Instagram e X |
| 0.5 | Mudar vídeos já enviados, playlists e números dos canais |
| 0.6 | Mac e Linux |

Cada fase só começa quando a anterior passa em todos os testes.

## 0.2: publicar no YouTube

- [x] Aplicativo sem canais, nomes nem pastas de ninguém. Quem abre encontra tudo vazio.
- [x] Tela Publicar no centro. Roteiro, etapas e projetos só aparecem para quem ligar em Configurações.
- [x] Login na página do Google, com a autorização no cofre de senhas do Windows.
- [x] Envio em partes, com pausa, retomada, fila e conferência do canal antes de cada vídeo.
- [x] Privado por padrão, agendamento, thumbnail e confirmação à parte para publicar.
- [x] Instalador de Windows.
- [ ] **Primeiro envio de verdade.** Até aqui, tudo foi testado contra um YouTube falso. Falta uma pessoa criar a credencial, conectar um canal e enviar um vídeo curto em privado.
- [ ] **Credencial oficial do NewzStudio**, para ninguém precisar criar a sua. Exige um projeto no Google Cloud, um site com a política de privacidade e a verificação do Google.
- [ ] **Crédito no aplicativo:** mostrar em Configurações que ele é do EMGN Studio, com o endereço emgngroup.com. Entra na próxima versão.
- [ ] **Assinatura digital**, que é paga. Sem ela, o Windows mostra um aviso ao instalar.

## Várias plataformas

A ideia é escolher o vídeo uma vez e marcar para onde ele vai. Cada plataforma tem o próprio login, os próprios limites e o próprio resultado, e a falha de uma não atrapalha as outras. O banco já guarda a plataforma de cada conexão e de cada envio.

O que cada uma permite, pela documentação oficial lida em 22/12/2026:

| Plataforma | Dá para enviar? | O que complica |
|---|---|---|
| YouTube | Sim, pronto | Cada pessoa cria a própria credencial, por enquanto |
| TikTok | Sim | Até o TikTok aprovar o aplicativo, ele só posta em conta **privada**, e o vídeo só aparece para o dono |
| Instagram | Sim, como Reels | Só conta profissional, ligada a uma Página do Facebook. O vídeo pode ter até 15 minutos e 300 MB |
| Facebook | Sim, como Reels de Página | Usa o mesmo login do Instagram. Só Páginas, até 90 segundos |
| X (Twitter) | Sim | É **pago por uso**: US$ 0,015 por post, ou US$ 0,20 se tiver link |
| Kwai | Não confirmado | Não achei documentação oficial de envio para outros aplicativos. Um projeto de terceiros diz que exige contrato com a empresa |

Quando uma plataforma não tiver um caminho oficial, o aplicativo não vai fingir que tem nem pedir a sua senha. O plano, nesse caso, é um botão que copia a legenda e abre o site para você postar.

### 0.3: base para várias plataformas e TikTok

1. **Destinos na tela Publicar:** marcar as plataformas de cada vídeo, com os campos que valem para todas em cima e o que é de cada uma embaixo.
2. **Conferência por plataforma:** duração, tamanho e formato, avisando antes de enviar.
3. **Um envio por destino:** cada um com o próprio andamento, erro e nova tentativa.
4. **TikTok:** login no navegador, escolha de quem pode ver e envio direto ou como rascunho.
5. **Copiar e abrir**, para as plataformas sem envio oficial.

**Pronta quando:** um vídeo puder ir ao YouTube e ao TikTok de uma vez, e a falha em um não repetir nem parar o outro.

### 0.4: Instagram, Facebook e X

1. **Instagram e Facebook:** um login só, da Meta, com a escolha da conta e da Página.
2. **X:** login no navegador. O custo por post aparece antes de confirmar.
3. **Agendamento feito pelo aplicativo**, para plataformas que não agendam sozinhas. Só funciona com o computador ligado e o aplicativo aberto, e a tela precisa dizer isso.

## 0.5: depois do envio

1. **Permissão maior no YouTube** (`youtube.force-ssl`), para mudar título e visibilidade e usar playlists. Cada canal é reconectado uma vez.
2. **Números** por canal e vídeo. O que a plataforma não informar aparece como "indisponível", nunca como zero.
3. **Acessibilidade:** uso completo com leitor de tela.
4. **Atualização automática** do aplicativo.

## 0.6: Mac e Linux

O código da tela e quase todo o resto já servem para os três sistemas. Falta:

1. Trocar o que é do Windows: o cofre de senhas, a trava do arquivo durante o envio e as janelas de arquivo.
2. Compilar e testar em cada sistema, porque não dá para gerar o de Mac no Windows.
3. No Mac, a assinatura da Apple, que é paga.

## O que depende de você

| Quando | O quê |
|---|---|
| Agora | Criar a credencial do Google pelo [passo a passo](docs/CONECTAR-YOUTUBE.md) e fazer o primeiro envio em privado |
| Antes da 0.3 | Criar a conta de desenvolvedor no TikTok |
| Antes da 0.4 | Ter conta profissional no Instagram e decidir se o custo do X vale a pena |
| Para distribuir | Decidir sobre a credencial oficial e a assinatura digital |

## Principais riscos

| Risco | Proteção |
|---|---|
| Publicar sem querer | Privado por padrão, visibilidade sempre informada e aviso à parte para público |
| Enviar no canal errado | Autorização presa ao identificador real do canal e conferida antes de cada envio |
| Enviar duas vezes | Perguntar à plataforma antes de repetir |
| Perder textos | Cópia diária e cópia antes de cada mudança no banco |
| Vazar acesso | Autorizações só no cofre de senhas |
| Uma plataforma mudar as regras | Conferir a documentação oficial no começo de cada fase |

## Fontes

- YouTube: [envio retomável](https://developers.google.com/youtube/v3/guides/using_resumable_upload_protocol), [videos.insert](https://developers.google.com/youtube/v3/docs/videos/insert)
- TikTok: [envio direto](https://developers.tiktok.com/docs/en/content-posting-api-reference-direct-post), [regras de uso](https://developers.tiktok.com/docs/en/content-sharing-guidelines), [login no computador](https://developers.tiktok.com/docs/en/login-kit-desktop)
- Instagram: [publicação](https://developers.facebook.com/documentation/instagram-platform/content-publishing), [limites do Reels](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media.md)
- Facebook: [Reels de Página](https://developers.facebook.com/documentation/video-api/guides/reels-publishing)
- X: [envio de mídia](https://docs.x.com/x-api/media/introduction), [preços](https://docs.x.com/x-api/getting-started/pricing)
- Kwai: [projeto de terceiros que cita a exigência de contrato](https://github.com/codelab-hub/videopost), sem confirmação oficial

## Fora deste plano

Editar vídeo, criar artes, produzir áudio e ativar monetização.
