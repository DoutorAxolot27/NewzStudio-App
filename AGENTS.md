# Guia para agentes

Leia [NewzStudio-v0.2.md](NewzStudio-v0.2.md) antes de mudar qualquer coisa: é a especificação. O [PLANO](PLANO.md) detalha as próximas fases e o [README](README.md) tem os comandos.

## Mapa

```
src/                    React + TypeScript
  lib/store.ts          estado (zustand), navegação, avisos e fila de gravações
  lib/actions.ts        toda ação que grava no banco ou pede algo ao backend
  lib/api.ts            chamadas tipadas aos comandos do Tauri
  lib/publish.ts        o que falta para enviar e como contar cada envio
  lib/dates.ts          dias e horários, sempre no fuso do computador; nunca use getDate()/setDate() nas telas
  lib/hooks.ts          relógio único, salvamento automático e fechamento seguro
  lib/search.ts         busca sem acentos
  lib/i18n.ts           idioma da tela; `t("texto em português")` é a chave da tradução
  lib/en.ts             os textos da tela em inglês
  lib/backend.ts        os avisos do Rust em inglês, traduzidos ao mostrar
  lib/sort.ts           arrastar para reordenar listas
  components/  views/   peças compartilhadas e uma tela por arquivo
  styles/base.css       cores e controles; escuro é cinza neutro, sem verde
src-tauri/
  migrations/           SQL, uma por versão do banco
  src/validate.rs       regras de entrada
  src/{channels,projects,videos,tasks,templates,settings}.rs
  src/presets.rs        padrão do canal e como ele chega aos vídeos
  src/playlists.rs      playlists do canal, como o YouTube informou da última vez
  src/files.rs          vídeo e thumbnail no computador; só o caminho é guardado
  src/uploads.rs        envios no banco e o que pode mudar em cada estado
  src/sender.rs         linha de trabalho que envia, retoma e acompanha
  src/google.rs         login e API do YouTube, sem regra de negócio
  src/accounts.rs       conectar e desconectar canais
  src/vault.rs          cofre de senhas do sistema
  src/language.rs       idioma das janelas do sistema e dos vídeos novos, dito pela tela
  src/fake.rs           Google falso dos testes em Rust
  src/commands.rs       repasse dos comandos, sem regra de negócio
  src/db.rs             abertura, migrations e troca de todos os dados
  src/copies.rs         cópias de segurança em arquivo
  src/transfer.rs       exportação e importação em JSON
scripts/compilar.mjs    compilação final, sem caminhos deste computador
scripts/abrir.mjs       troca o programa instalado pelo recém-compilado e abre, sem instalador
e2e/                    controla o .exe real com dados temporários e um Google falso
```

## Regras do projeto

- O backend valida tudo. O frontend limita os campos só por conforto.
- Nunca altere uma migration existente; crie a próxima e acrescente em `db.rs`.
- Tabelas novas usam `STRICT` e `AUTOINCREMENT`. Datas vão em UTC (`AAAA-MM-DDTHH:MM:SSZ`).
- Gravações passam por `enqueue`, porque os comandos do Tauri rodam em paralelo.
- A janela só fecha depois de gravar tudo (`useSafeClose`). Texto novo que salva sozinho usa o mesmo salvamento automático, para entrar nessa conta.
- `reorder` em `actions.ts` e `move_to` em `videos.rs` precisam dar o mesmo resultado. Mude os dois e seus testes juntos.
- Tabela nova entra em `TABLES` (`transfer.rs`) para ser exportada, ou em `LOCAL` se guardar caminhos, conexões ou envios. Regra nova em `validate.rs` vale também em `check`, no mesmo arquivo.
- A contagem de tags também existe nos dois lados (`text.ts` e `validate.rs`), e o jeito de vestir o título também (`dressTitle` em `publish.ts` e `retitle` em `presets.rs`).
- Um vídeo excluído fica em `videos` com `deleted_at`. Toda consulta de vídeos em uso precisa de `deleted_at IS NULL`.
- Mudar o padrão do canal nunca troca o que a pessoa escreveu: só o que ainda está igual ao padrão anterior.
- Conectar pede sempre as três permissões, incluindo `youtube.force-ssl`, por decisão do dono em 29/12/2026. Quem recusar a terceira só fica sem as playlists. Usar essa permissão para algo novo (mudar ou apagar no canal) exige atualizar antes a janela de conectar e `docs/PRIVACIDADE.md`.
- Todo texto de tela é escrito em português do Brasil e tem versão em inglês: use `t`, `rich` ou `plural` e traduza em `en.ts`. O Rust escreve os avisos só em português, e a versão em inglês fica em `backend.ts`; o que o Rust mostra sem passar pela tela usa `say`. Os testes de `i18n.test.ts` acusam o que faltar.
- O aplicativo é para qualquer pessoa: nada de canais, nomes, contas ou caminhos de alguém no código, nos testes ou no banco inicial. Só o crédito à EMGN, ao EMGN Studio e à APSO Studio pode aparecer. Nos testes, use canais inventados.
- A tela não recebe caminhos completos, a não ser o da prévia, e nunca os mostra.
- Simples por padrão: roteiro, etapas e projetos só aparecem com `settings.planning`. Desde a 0.2.3, só quem já usava tem a opção, e apenas para desligar.
- Nada de credencial, fuso ou outra coisa de desenvolvedor em Configurações. A credencial própria fica na janela de conectar.
- Não invente dados, respostas da API nem sucesso.
- Credencial, autorizações e endereços de sessão ficam só no cofre (`vault.rs`): nunca no Git, nos logs, no banco, na exportação ou em um aviso.
- A tela só muda o estado de um envio pelo aviso `envio-mudou`, nunca pela resposta de um comando, que pode chegar atrasada.
- Depois de uma falha com resposta duvidosa, pergunte ao YouTube antes de repetir, para não duplicar.
- Não envie vídeos reais em testes sem autorização específica.
- Ao enviar ao YouTube, informe sempre `privacyStatus`: sem ele, o vídeo sai público.
- Para distribuir, use `npm run app` ou `npm run instalador`, nunca `tauri build` direto.
- Ao testar o instalador em silêncio (`/S`), passe caminhos só com `\`. Ele procura `/R` (abrir ao terminar) na linha inteira, e um caminho como `.../release/...` abre o aplicativo com os dados reais de quem testa.

## Antes de entregar

```powershell
npm run typecheck
npm test
npm run test:rust
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
npm run app
npm run test:e2e
```
