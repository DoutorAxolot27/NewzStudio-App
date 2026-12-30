# NewzStudio — especificação para Claude Code / Codex
Versão 0.2.5 • Revisada • 29/12/2026

## Objetivo
Aplicativo desktop, local-first e simples, para qualquer pessoa **enviar vídeos** aos próprios canais e organizar o que vem depois. O centro é: escolher o arquivo, conferir e enviar. Ideias, calendário e visão geral ajudam; roteiro, etapas de produção e projetos existem, mas só aparecem para quem já usava antes da 0.2.3. Começa no Windows e no YouTube; outras plataformas, Mac e Linux vêm depois.

O aplicativo distribuído nunca traz canais, nomes, contas, caminhos nem textos de quem o criou ou compilou. A única exceção é o crédito à EMGN, ao EMGN Studio e à APSO Studio. Quem abre encontra tudo vazio, e a interface não mostra caminhos completos de pastas.

## Instruções ao agente
Inspecione o repositório antes de alterar arquivos. Preserve funcionalidades existentes. Se vazio, inicialize Tauri 2 + React + TypeScript + Rust + SQLite. Use versões estáveis compatíveis e lockfiles. Documente pré-requisitos Windows (Rust, Node LTS, ferramentas C++ e WebView2), comandos de instalação, `npm run tauri dev`, `npm run tauri build`, testes e empacotamento. Não invente respostas da API nem simule sucesso real. Modo demo deve ser identificado. Não publique vídeos durante testes sem autorização específica.

## Múltiplas contas e canais — requisito obrigatório
Aceitar várias contas Google e vários canais por conta, sem limite artificial e sem exigir migração de propriedade. São conceitos separados: **canal** (como a pessoa organiza os vídeos aqui) e **conexão** (a autorização de uma plataforma para um canal). Grupos de canais são opcionais e servem só para arrumar a lista.

- Vincular cada autorização ao ID real do canal retornado por `channels.list(mine=true)`, nunca só ao nome ou e-mail. Um token não autoriza todos os canais da conta: cada canal pode exigir sua própria autorização.
- Permitir conectar, reconectar e desconectar individualmente; nunca substituir a autorização de outro canal durante um novo login.
- Isolar falhas por canal: um erro em um não bloqueia os outros nem apaga rascunhos. Respeitar as cotas compartilhadas do projeto Google Cloud.
- Não contornar supervisão familiar, restrições etárias, suspensões ou políticas do YouTube. Se houver bloqueio, interromper a operação e orientar a resolução oficial.
- Não armazenar histórico pessoal da conta no aplicativo.
- Testar várias contas, vários canais em uma conta, token revogado, autorização negada e canal indisponível. Não realizar uploads reais sem autorização específica.

## Várias plataformas
A partir da 0.3, um vídeo pode ir a mais de uma plataforma. Cada destino tem conexão, limites, envio e resultado próprios, e a falha de um não afeta os outros. Usar só APIs oficiais; onde não houver, oferecer copiar o texto e abrir o site, sem pedir senha, copiar cookies nem automatizar o navegador. O que cada plataforma permite está no [PLANO](PLANO.md), com as fontes.

## Interface
Sidebar: Canais, Publicar, Calendário, Visão geral, Ideias, Configurações. Com o planejamento ligado, também Produção (kanban) e Projetos; desde a 0.2.3, a opção só aparece para quem já usava, e apenas para desligar. Configurações não mostra credencial, fuso nem outros detalhes técnicos. Visão geral mostra os próximos vídeos e as tarefas, e a grade de quatro semanas só com mais de um canal. Tema claro/escuro, português do Brasil e inglês (o do computador, até a pessoa escolher em Configurações), identidade verde neutra no tema claro e cinza neutro, sem verde, no escuro, com cores configuráveis por canal. Kanban de vídeos: ideia → roteiro → gravação → edição → revisão → pronto → enviado → publicado. Sem o planejamento, tudo entre a ideia e o envio aparece como "A publicar". "Enviado" e "publicado" passam sozinhos depois do envio e também podem ser marcados à mão. Calendário mensal/semanal com horário, sempre no fuso do computador.

Tela Publicar: canal com nome confirmado no YouTube, arquivo local escolhido ou solto na janela, preview do vídeo e da thumbnail, título (até 100 caracteres), descrição (até 5.000), tags (até 500 no total), categoria, idioma, público infantil (decisão explícita do usuário), declaração de conteúdo alterado/sintético quando aplicável, privacidade, horário. Shorts é uma intenção editorial; classificação final depende do YouTube. O arquivo é medido na tela, para separar Shorts de vídeos longos e avisar quando não combina com o tipo escolhido. Exibir resumo e exigir confirmação explícita antes de enviar. Privado por padrão. Título e descrição não aceitam `<` nem `>`. Não inferir público infantil pelo estilo de animação. Templates por canal com links, créditos e descrição editáveis.

Padrão do canal: um para vídeos longos e outro para Shorts, com começo e fim do título, descrição, tags, categoria, idioma, visibilidade, público infantil, playlists e horários de costume. Vale para vídeos novos e, se a pessoa quiser, para os que esperam envio, sem trocar o que ela escreveu. A resposta sobre público infantil só vem do padrão quando a própria pessoa a escolheu, e aparece na confirmação do envio.

Excluir um vídeo não pergunta nada, porque pode ser desfeito: ele fica 30 dias na lixeira. Apagar de vez e apagar uma cópia de segurança pedem confirmação. Nada disso muda o arquivo do computador nem o YouTube; o aviso e a lixeira dizem quando o vídeo continua lá e levam ao Studio.

Tela final e cards não existem na API do YouTube. O aplicativo não simula: depois do envio, explica os passos e abre o Studio.

## Arquitetura
Frontend React → comandos Tauri tipados → serviços Rust → SQLite / cofre do sistema / API Google. O envio roda em uma linha de trabalho própria, um vídeo por vez. Nos testes, um servidor falso neste computador faz o papel do Google; não existe modo de demonstração no aplicativo. Backend valida todos os parâmetros e caminhos; frontend não recebe refresh tokens. Sem servidor obrigatório no MVP. Arquivos de vídeo ficam locais; guardar caminho, tamanho e data, detectar alteração/ausência antes de enviar e impedir que o arquivo mude durante o envio.

## Modelo de dados
Regra do guia visual: **um projeto, vários vídeos**. Por isso canal, etapa, roteiro e data pertencem ao vídeo, não ao projeto.

Criadas na fase 0.1:
- google_profiles: id, alias, position. São os grupos de canais; sem senhas e sem e-mail.
- channels: id, name, code (sigla), color, role, description, profile_id opcional, position.
- projects: id, title, description, created_at, updated_at.
- videos: id, project_id opcional, channel_id, title, idea, script, stage, format, scheduled_at_utc, position, created_at, updated_at.
- drafts: video_id (um por vídeo), description, tags_json, language.
- tasks: id, video_id opcional, title, done, due_on, created_at.
- templates: id, channel_id, name, description, links, credits, tags_json.
- settings: key, value (tema, início da semana, planejamento).

Acrescentadas na fase 0.2:
- drafts ganha category, visibility, made_for_kids (vazio até a pessoa responder) e synthetic.
- files: video_id, kind, path, size, modified. Nunca exportada.
- connections: channel_id, platform, youtube_id (único), title, avatar, status, checked_at. Nunca exportada.
- uploads: id, video_id, platform, youtube_id, request_json (o que foi confirmado), state, sent, total, started_at, remote_id, remote_state, remote_privacy, thumb, error, created_at, finished_at. Nunca exportada.

Acrescentadas na fase 0.2.1:
- presets: channel_id, format, title_start, title_end, description, tags_json, category, language, visibility, made_for_kids (vazio: perguntar), playlists_json, times_json.
- playlists: channel_id, id, title, position. Vêm do YouTube e nunca são exportadas.
- videos ganha deleted_at (vazio: em uso); files ganha width, height e seconds; drafts ganha playlists_json; connections ganha playlists (permissão dada); uploads ganha playlists e playlists_error.

Credencial, autorizações e endereços de sessão ficam só no cofre do sistema.

Usar migrations, chaves estrangeiras, transações, cópia de segurança antes de migrar e backup/exportação JSON sem credenciais. Sessões de upload são sensíveis e devem ficar protegidas. Datas em UTC no banco, exibidas no fuso do computador.

## Google OAuth e APIs
Criar projeto Google Cloud e configurar consentimento OAuth para aplicativo desktop; ativar YouTube Data API v3 e, futuramente, Analytics API. Abrir navegador do sistema, usar authorization code com PKCE quando suportado, state aleatório e callback loopback. Nunca solicitar senha Google, usar cookies copiados ou automação de navegador. Usar escopos mínimos por fase: `youtube.upload` e `youtube.readonly` na 0.2 (enviar, trocar thumbnail e identificar o canal); `youtube.force-ssl` para as playlists e, na 0.5, para mudar vídeos já enviados, porque `playlistItems.insert` e `videos.update` não aceitam `youtube.upload`. Desde a 0.2.4, conectar pede as três de uma vez; quem recusar a última só fica sem as playlists, e as conexões antigas continuam valendo. O aplicativo desktop é um cliente público: usar sempre PKCE e não tratar o client secret como segredo. Com a tela de consentimento em modo "Testing", a autorização expira em 7 dias; tratar isso como reconexão normal e publicar a tela antes do uso diário. Consultar channels.list(mine=true), associar credencial ao ID retornado e confirmar identidade antes de cada upload. Se canal de marca não aparecer, orientar autorização oficial; não contornar permissões. Permitir revogar/desconectar. Tokens no Windows Credential Manager ou cofre equivalente. Não registrar tokens, segredos, URLs de sessão ou dados pessoais nos logs. Configuração OAuth, verificação e limites dependem do projeto real; não prometer acesso irrestrito.

## Fluxo de publicação
1. Validar arquivo e metadados, conexão, canal e consentimento; mostrar resumo.
2. Iniciar videos.insert com upload resumível, snippet e status; gravar progresso e recuperar após interrupção quando possível.
3. Salvar ID remoto imediatamente; verificar canal retornado. Em resultado ambíguo, reconciliar antes de repetir para evitar duplicatas.
4. Consultar videos.list para processamento; enviar thumbnail via thumbnails.set (Shorts após processamento) e colocar nas playlists marcadas, consultando antes para não repetir. Falha em uma dessas etapas não desfaz o envio e pode ser repetida sozinha.
5. Enviar sempre `status.privacyStatus` explícito: sem ele, o YouTube publica como **público**. Para agendar, usar vídeo privado nunca publicado e status.publishAt futuro em UTC; validar horário e confirmar antes de configurar. Um `publishAt` no passado publica imediatamente: recusar no backend, com margem de segurança, e validar de novo no momento do envio. Público exige um aviso à parte na confirmação.
6. Exibir link remoto, estado real e erros. Upload concluído não significa processamento/publicação concluídos. Agendamento confirmado pelo YouTube funciona com PC desligado; fila local não envia com aplicativo/PC desligado.
7. Retry com backoff para erros transitórios; tratar 401, 403, 429, quota, arquivo ausente, cancelamento e falhas parciais. Não repetir indefinidamente. Permitir retomar apenas a etapa que falhou.
8. Cota padrão por projeto Google Cloud, somando todos os canais: 100 envios por dia, em cota própria, e 10.000 unidades por dia para o restante (videos.update, thumbnails.set e playlistItems.insert custam 50 cada; listagens custam 1). A cota renova à meia-noite do horário do Pacífico.
9. Desde 02/11/2026, vídeos enviados por projetos de API não verificados não ficam mais travados em privado. A privacidade depende só do que o aplicativo enviar.

## Analytics e monetização
Fase 0.5: estatísticas básicas disponíveis por canal e vídeo. Depois: relatórios autorizados com yt-analytics.readonly e, opcionalmente, yt-analytics-monetary.readonly. Receita estimada somente quando disponível; mostrar indisponível em vez de zero fictício. Não implementar ativação de anúncios, aprovação YPP, pagamentos, gestão fiscal ou disputas Content ID: encaminhar ao YouTube Studio oficial. Não confundir receita estimada com pagamento final. AdSense exige adulto elegível; menores precisam de responsável legal para pagamentos conforme regras oficiais. Não contornar restrições etárias. Respeitar políticas de dados, retenção, exclusão e revogação da API.

## Roadmap e critérios de aceite
- 0.1: shell desktop, canais, projetos e vídeos, SQLite, kanban, tarefas, templates e calendário; persistência após reiniciar.
- 0.1.1: cópia de segurança diária, restauração, exportação e importação em JSON, busca e ordem dos canais.
- 0.2: aplicativo sem dados de ninguém, tela Publicar, login do Google por canal, envio real com retomada, thumbnail, agendamento e instalador de Windows. Testar contra um Google falso local; o primeiro envio real depende de autorização.
- 0.2.1: padrão do canal, Shorts separados, horários prontos, playlists, lixeira e atalho para tela final e cards.
- 0.3: vários destinos por vídeo, TikTok, e copiar e abrir onde não houver API oficial.
- 0.4: Instagram, Facebook e X.
- 0.5: alterar vídeos enviados, estatísticas e acessibilidade.
- 0.6: Mac e Linux.
Testes unitários de validação, estados e horários; integração SQLite e provider mock; testes de UI e teste manual privado com conta autorizada. Não incluir credenciais no Git. Entregar README, AGENTS.md, .gitignore, migrations, testes e lista de limitações reais.

## Referências oficiais consultadas
- https://developers.google.com/youtube/data/reference/rest/v3/videos
- https://developers.google.com/youtube/data/reference/rest/v3/videos/insert
- https://developers.google.com/youtube/data/reference/rest/v3/thumbnails/set
- https://developers.google.com/youtube/v3/docs/playlistItems/insert
- https://developers.google.com/youtube/v3/docs/playlists/list
- https://support.google.com/youtube/answer/6388789
- https://support.google.com/youtube/answer/6140493
- https://developers.google.com/youtube/v3/determine_quota_cost
- https://developers.google.com/youtube/v3/revision_history
- https://developers.google.com/identity/protocols/oauth2/native-app
- https://developers.google.com/youtube/analytics/reference
- https://support.google.com/adsense/answer/72857/
- https://support.google.com/adsense/answer/9724

## Histórico
- 0.2.5 (29/12/2026): aplicativo em português e em inglês, a pedido de quem usa.
- 0.2.4 (29/12/2026): conectar pede todas as permissões de uma vez e explica os passos na página do Google.
- 0.2.3 (29/12/2026): telas reorganizadas a pedido de quem usa; fuso sempre o do computador; credencial e planejamento fora de Configurações; lixeira diz o que continua no YouTube.
- 0.2.1 (23/12/2026): padrão do canal, abas de Shorts, horários prontos, lixeira e playlists, adiantadas da 0.5 com permissão opcional. Tela final e cards conferidos na documentação oficial: sem API.
- 0.2.2 (23/12/2026): janela de conectar mais curta; a ajuda sobre o aviso do Google fica recolhida e aparece durante a espera.
- 0.2, simplificação (22/12/2026): publicação no centro e planejamento opcional; dados pessoais retirados; login e envio real adiantados da 0.3 e da 0.4, no lugar da fila de demonstração; instalador adiantado da 0.5; várias plataformas, Mac e Linux incluídos no roadmap.
- 0.2, ajuste (22/12/2026): fase 0.1.1 incluída no roadmap, com a exportação adiantada da 0.5.
- 0.2 (22/12/2026): seções de contas unificadas; `channel_authorizations` definida uma única vez; canal e etapa movidos do projeto para o vídeo; tarefas, idioma e configurações incluídos no banco; escopos, cota, privacidade e agendamento conferidos na documentação oficial; sidebar com Produção separada de Projetos.
- 0.1.1 (15/12/2026): proposta original.
