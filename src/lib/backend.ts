/**
 * Os avisos do backend em inglês. Ele escreve sempre em português, e é assim que ficam guardados no banco:
 * a tradução acontece ao mostrar, para acompanhar o idioma de agora.
 * A chave é o texto do Rust, com `{nome}` no lugar do que muda. Um teste confere se todos estão aqui.
 */
import { fill, language } from "./i18n";

/** Estas partes também são textos do backend. As outras são nomes e números, e passam como vieram. */
const INNER = new Set(["message", "reason", "label", "thing", "videos", "list"]);

const messages: Record<string, string> = {
  // O que envolve outro texto
  "{thing} não existe mais.": "{thing} no longer exists.",
  "Não foi possível abrir os dados do NewzStudio. {message}": "NewzStudio's data couldn't be opened. {message}",
  "Não foi possível acessar os dados: {message}": "The data couldn't be accessed: {message}",
  "Não foi possível usar o arquivo: {message}": "The file couldn't be used: {message}",
  "Não foi possível usar o cofre de senhas do sistema: {reason}.": "The system's password vault couldn't be used: {reason}.",
  "{message} Tentando de novo…": "{message} Trying again…",
  "O vídeo foi enviado, mas a thumbnail não. {message}": "The video was uploaded, but the thumbnail wasn't. {message}",
  "O vídeo foi enviado, mas não entrou em {list}": "The video was uploaded, but wasn't added to {list}",
  "Este arquivo não pode ser importado: {reason}. Nada foi alterado.": "This file can't be imported: {reason}. Nothing was changed.",
  "Esta cópia não pode ser restaurada: {message} Nada foi alterado.": "This backup can't be restored: {message} Nothing was changed.",
  "Falha na cópia de segurança: {message}": "The backup failed: {message}",
  "Falha na atualização {version} do banco: {message}": "Database update {version} failed: {message}",
  "O perfil": "This group",
  "O canal": "This channel",
  "O projeto": "This project",
  "O vídeo": "This video",
  "A tarefa": "This task",
  "O modelo": "This template",
  "O envio": "This upload",
  "A cópia": "This backup",
  "O arquivo": "This file",

  // Campos
  "Preencha o campo {label}.": "Fill in the {label}.",
  "O campo {label} deve ter uma linha só.": "The {label} must be a single line.",
  "O campo {label} aceita até {max} caracteres.": "The {label} can have up to {max} characters.",
  "Valor inválido para {label}.": "Invalid value for the {label}.",
  "apelido": "group name",
  "categoria": "category",
  "começo do título": "beginning of the title",
  "créditos": "credits",
  "descrição": "description",
  "etapa": "stage",
  "fim do título": "end of the title",
  "formato": "video type",
  "ideia": "notes",
  "idioma": "language",
  "início da semana": "start of the week",
  "links": "links",
  "nome": "name",
  "nome do modelo": "template name",
  "nome do projeto": "project name",
  "opção": "option",
  "roteiro": "script",
  "sigla": "initials",
  "tag": "tag",
  "tarefa": "task",
  "tema": "theme",
  "assunto": "topic",
  "título": "title",
  "visibilidade": "visibility",
  "Use uma cor no formato #rrggbb.": "Use a color in the #rrggbb format.",
  "Data e hora inválidas.": "Invalid date and time.",
  "Data inválida.": "Invalid date.",
  "Horário inválido.": "Invalid time.",
  "Playlist inválida.": "Invalid playlist.",
  "Escolha até {max} playlists por vídeo.": "Choose up to {max} playlists per video.",
  "Uma tag não pode ter vírgula nem quebra de linha.": "A tag can't have commas or line breaks.",
  "As tags somam {total} caracteres; o YouTube aceita até {max}.": "The tags add up to {total} characters; YouTube allows up to {max}.",
  "O começo e o fim do título somam até {max} caracteres, para sobrar lugar para o resto.":
    "The beginning and the end of the title can add up to {max} characters, to leave room for the rest.",
  "Guarde até {max} horários por dia.": "Save up to {max} times a day.",

  // Canais e login
  "“{channel}” já está conectado em “{name}”. Escolha outro canal na página do Google.":
    "“{channel}” is already connected to “{name}”. Choose another channel on the Google page.",
  "Você escolheu “{channel}”, mas este canal é o “{expected}”. Tente de novo e escolha “{again}”, ou desconecte antes para trocar.":
    "You chose “{channel}”, but this channel is “{expected}”. Try again and choose “{again}”, or disconnect first to switch.",
  "Falta a credencial do Google. Escolha uma ao conectar o canal.": "The Google credential is missing. Choose one when you connect the channel.",
  "Este não é o arquivo de credencial do Google Cloud.": "This isn't the Google Cloud credential file.",
  "Esta credencial é do tipo “Aplicativo da Web”. Crie outra do tipo “App para computador”.":
    "This credential is a “Web application”. Create another one of type “Desktop app”.",
  "O identificador desta credencial não é do Google.": "This credential's ID isn't from Google.",
  "O sistema não gerou um código seguro para o login.": "The system couldn't generate a secure code for the sign-in.",
  "Conecte este canal ao YouTube antes.": "Connect this channel to YouTube first.",
  "Não foi possível abrir o navegador.": "The browser couldn't be opened.",
  "Há um vídeo sendo enviado para este canal. Pause ou cancele antes.": "A video is being uploaded to this channel. Pause or cancel it first.",
  "O canal foi desconectado.": "The channel was disconnected.",
  "O login demorou demais. Tente de novo.": "The sign-in took too long. Try again.",
  "O acesso não foi autorizado. Nada foi conectado.": "Access wasn't authorized. Nothing was connected.",
  "A lista de canais mudou. Tente de novo.": "The channel list changed. Try again.",
  "{count} vídeo": "{count} video",
  "{count} vídeos": "{count} videos",
  "Este canal tem {videos}. Mova ou exclua antes de remover o canal.":
    "This channel has {videos}. Move or delete them before removing the channel.",
  "Este canal tem {videos} na lixeira. Esvazie a lixeira antes de remover o canal.":
    "This channel has {videos} in the trash. Empty the trash before removing the channel.",

  // Dados e cópias
  "Algo deu errado. Tente de novo.": "Something went wrong. Try again.",
  "Este arquivo é grande demais para ser uma exportação do NewzStudio.": "This file is too big to be a NewzStudio export.",
  "Esta cópia está estragada. Nada foi alterado.": "This backup is damaged. Nothing was changed.",
  "Há um vídeo sendo enviado. Pause ou cancele antes de trocar os dados.":
    "A video is being uploaded. Pause or cancel it before replacing the data.",
  "Outro programa está usando os dados. Nada foi alterado; tente de novo.":
    "Another program is using the data. Nothing was changed; try again.",
  "a versão dele é inválida": "its version is invalid",
  "há itens soltos.": "some items don't belong to anything.",
  "O arquivo está estragado.": "The file is damaged.",
  "Outro programa está usando o arquivo.": "Another program is using the file.",
  "A versão do banco é inválida.": "The database version is invalid.",
  "Eles foram criados por uma versão mais nova do aplicativo.": "It was created by a newer version of the app.",
  "o texto dele está corrompido": "its text is corrupted",
  "ele não é uma exportação do NewzStudio ou está incompleto": "it isn't a NewzStudio export, or it's incomplete",
  "ele é de outro programa": "it's from another program",
  "ele foi criado por uma versão mais nova": "it was created by a newer version",
  "a parte “{table}” é desconhecida": "the part “{table}” is unknown",
  "falta a parte “{table}”": "the part “{table}” is missing",
  "o campo “{column}” é desconhecido": "the field “{column}” is unknown",
  "o campo “{column}” é inválido": "the field “{column}” is invalid",
  "há um item inválido em “{table}”": "there's an invalid item in “{table}”",
  "há um valor fora do formato.": "there's a value in the wrong format.",
  "há uma lista fora do formato.": "there's a list in the wrong format.",
  "há tags fora do formato.": "there are tags in the wrong format.",
  "há um padrão de canal fora do formato.": "there are channel defaults in the wrong format.",
  "o acesso foi negado": "access was denied",
  "o conteúdo é grande demais": "the content is too large",
  "ele não está disponível": "it isn't available",
  "ele não respondeu como esperado": "it didn't respond as expected",

  // Arquivos
  "“{name}” está em uso por outro programa. Espere ele terminar e tente de novo.":
    "“{name}” is being used by another program. Wait for it to finish and try again.",
  "“{name}” não está mais onde estava. Escolha o arquivo de novo.": "“{name}” is no longer where it was. Choose the file again.",
  "O Windows não deixou abrir “{name}”.": "Windows didn't allow opening “{name}”.",
  "O nome do arquivo tem um caractere inválido.": "The file name has an invalid character.",
  "“{name}” não é um vídeo que o YouTube aceita.": "“{name}” isn't a video YouTube accepts.",
  "A thumbnail precisa ser uma imagem JPG ou PNG.": "The thumbnail must be a JPG or PNG image.",
  "“{name}” está vazio.": "“{name}” is empty.",
  "O YouTube aceita vídeos de até 256 GB.": "YouTube accepts videos up to 256 GB.",
  "A thumbnail pode ter até 50 MB.": "The thumbnail can be up to 50 MB.",
  "“{name}” não é uma imagem JPG ou PNG de verdade.": "“{name}” isn't really a JPG or PNG image.",
  "“{name}” mudou depois de ser escolhido. Escolha o arquivo de novo.": "“{name}” changed after you chose it. Choose the file again.",
  "Não deu para medir este vídeo.": "This video couldn't be measured.",
  "Solte um arquivo só.": "Drop just one file.",
  "Não foi possível mostrar a prévia.": "The preview couldn't be shown.",

  // O que o YouTube e o Google respondem
  "O YouTube respondeu algo que não dá para entender.": "YouTube replied with something that can't be understood.",
  "Sem conexão com o YouTube.": "No connection to YouTube.",
  "O limite diário de envios do aplicativo acabou. Ele volta de madrugada, à meia-noite da Califórnia.":
    "The app's daily upload limit was reached. It resets at midnight, California time.",
  "O YouTube não aceita mais envios deste canal por hoje. Tente de novo amanhã.":
    "YouTube isn't accepting more uploads from this channel today. Try again tomorrow.",
  "Esta conta do Google ainda não tem um canal no YouTube.": "This Google account doesn't have a YouTube channel yet.",
  "Esta conta do Google não tem um canal no YouTube.": "This Google account doesn't have a YouTube channel.",
  "A YouTube Data API v3 está desativada no seu projeto do Google Cloud. Ative e tente de novo em alguns minutos.":
    "The YouTube Data API v3 is disabled in your Google Cloud project. Enable it and try again in a few minutes.",
  "Faltou uma permissão. Conecte o canal de novo e deixe todas marcadas.":
    "A permission is missing. Reconnect the channel and leave them all selected.",
  "Faltou uma permissão. Tente de novo e deixe todas marcadas na página do Google.":
    "A permission is missing. Try again and leave them all selected on the Google page.",
  "O YouTube recusou o título.": "YouTube rejected the title.",
  "O YouTube recusou a descrição.": "YouTube rejected the description.",
  "O YouTube recusou as tags.": "YouTube rejected the tags.",
  "O YouTube não aceita esta categoria.": "YouTube doesn't accept this category.",
  "O YouTube recusou o horário marcado.": "YouTube rejected the scheduled time.",
  "O YouTube não deixa este canal usar essa visibilidade.": "YouTube doesn't let this channel use that visibility.",
  "A playlist não existe mais.": "The playlist no longer exists.",
  "A playlist está cheia.": "The playlist is full.",
  "O YouTube não deixou mexer nesta playlist.": "YouTube didn't allow changing this playlist.",
  "Esta playlist não aceita vídeos de aplicativos.": "This playlist doesn't accept videos from apps.",
  "O YouTube recusou a imagem da thumbnail.": "YouTube rejected the thumbnail image.",
  "O arquivo passa do tamanho que o YouTube aceita.": "The file is larger than YouTube allows.",
  "O YouTube pediu para esperar um pouco.": "YouTube asked to wait a little.",
  "A autorização deste canal venceu. Conecte de novo.": "This channel's authorization expired. Reconnect it.",
  "O YouTube não encontrou o que foi pedido.": "YouTube couldn't find what was requested.",
  "O YouTube não deixou este canal fazer isso. Confira no YouTube Studio se há alguma restrição.":
    "YouTube didn't let this channel do that. Check YouTube Studio for any restrictions.",
  "O YouTube está com problemas no momento.": "YouTube is having problems right now.",
  "O YouTube recusou o pedido ({code}).": "YouTube rejected the request ({code}).",
  "O Google não aceita mais a credencial do aplicativo. Troque ao conectar o canal.":
    "Google no longer accepts the app's credential. Change it when you connect the channel.",
  "O login do Google está com problemas no momento.": "Google sign-in is having problems right now.",
  "O Google recusou o login. Tente conectar de novo.": "Google rejected the sign-in. Try connecting again.",
  "O Google não confirmou.": "Google didn't confirm.",
  "O YouTube indicou um endereço de envio desconhecido.": "YouTube gave an unknown upload address.",
  "Uma das playlists marcadas não está mais neste canal. Confira as playlists.":
    "One of the selected playlists is no longer on this channel. Check the playlists.",

  // Antes de enviar
  "Este vídeo está na fila de envio. Para mudar algo, cancele o envio antes.":
    "This video is in the upload queue. To change anything, cancel the upload first.",
  "Este vídeo está na fila de envio. Cancele o envio antes de excluir.":
    "This video is in the upload queue. Cancel the upload before deleting it.",
  "Este vídeo já foi enviado. Mude pelo YouTube Studio.": "This video was already uploaded. Change it in YouTube Studio.",
  "Escolha o arquivo do vídeo.": "Choose the video file.",
  "O vídeo mudou depois da confirmação. Confira e envie de novo.":
    "The video changed after you confirmed. Check it and upload again.",
  "Para usar playlists, conecte o canal de novo e permita as playlists.": "To use playlists, reconnect the channel and allow playlists.",
  "A autorização deste canal venceu. Conecte de novo em Canais.": "This channel's authorization expired. Reconnect it in Channels.",
  "Conecte este canal ao YouTube antes de enviar.": "Connect this channel to YouTube before uploading.",
  "Responda se o vídeo é feito para crianças.": "Say if the video is made for kids.",
  "O YouTube não aceita os sinais < e > no título nem na descrição.":
    "YouTube doesn't accept the < and > signs in the title or description.",
  "Escolha o dia e o horário da publicação.": "Choose the publishing date and time.",
  "Escolha um horário com pelo menos 15 minutos de folga.": "Pick a time at least 15 minutes from now.",
  "Não foi possível preparar o envio.": "The upload couldn't be prepared.",
  "Só dá para tirar da lista um envio cancelado.": "Only a canceled upload can be removed from the list.",

  // Durante e depois do envio
  "O arquivo já foi todo entregue e não deu para confirmar com o YouTube se o vídeo existe. Tente cancelar de novo quando a conexão voltar.":
    "The whole file was delivered, but YouTube couldn't confirm whether the video exists. Try canceling again when the connection is back.",
  "O YouTube parou de receber o arquivo.": "YouTube stopped receiving the file.",
  "Conecte este canal ao YouTube de novo, em Canais.": "Reconnect this channel to YouTube, in Channels.",
  "A autorização é do canal “{channel}”, e não do escolhido. Desconecte e conecte de novo em Canais.":
    "The authorization is for the channel “{channel}”, not the chosen one. Disconnect and reconnect it in Channels.",
  "O horário marcado já passou. Cancele este envio, escolha outro horário e envie de novo.":
    "The scheduled time has passed. Cancel this upload, pick another time and upload again.",
  "O YouTube está terminando de receber o vídeo.": "YouTube is finishing receiving the video.",
  "A imagem não é JPG nem PNG.": "The image isn't a JPG or PNG.",
  "O YouTube recusou: este vídeo já existe no canal.": "YouTube rejected it: this video is already on the channel.",
  "O YouTube recusou por direitos autorais.": "YouTube rejected it for copyright reasons.",
  "O YouTube recusou: o vídeo é longo demais para este canal.": "YouTube rejected it: the video is too long for this channel.",
  "O YouTube recusou por causa das regras da plataforma.": "YouTube rejected it because of its policies.",
  "O YouTube não conseguiu ler este arquivo.": "YouTube couldn't read this file.",
  "O arquivo chegou vazio ao YouTube.": "The file reached YouTube empty.",
  "O arquivo é pequeno demais para o YouTube.": "The file is too small for YouTube.",
  "O YouTube registrou o envio como interrompido.": "YouTube recorded the upload as interrupted.",
  "O YouTube recusou: a conta do canal está suspensa ou encerrada.":
    "YouTube rejected it: the channel's account is suspended or closed.",
  "O YouTube recusou este vídeo. Veja o motivo no YouTube Studio.": "YouTube rejected this video. See why in YouTube Studio.",
};

const escaped = (text: string) => text.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
const patterns = Object.entries(messages)
  .filter(([text]) => text.includes("{"))
  .map(([text, english]) => ({
    names: [...text.matchAll(/\{(\w+)\}/g)].map((found) => found[1]!),
    // O texto fixo mais longo vence: “{message} Tentando de novo…” não pode esconder o que veio dentro.
    size: text.replace(/\{\w+\}/g, "").length,
    shape: new RegExp(`^${escaped(text).replace(/\{\w+\}/g, "([^]+)")}$`),
    english,
  }))
  .sort((a, b) => b.size - a.size);

/** “Playlist”: motivo “Outra”: motivo. */
const problems = (list: string) =>
  list.replace(/(“[^”]*”: )([^]+?)(?= “[^”]*”: |$)/g, (_, title: string, reason: string) => title + english(reason));

export function english(text: string): string {
  const exact = messages[text];
  if (exact !== undefined) return exact;
  for (const { names, shape, english: found } of patterns) {
    const parts = shape.exec(text)?.slice(1);
    if (!parts) continue;
    const inner = (name: string, part: string) =>
      name === "list" ? problems(part) : INNER.has(name) ? english(part) : part;
    return fill(found, Object.fromEntries(names.map((name, index) => [name, inner(name, parts[index]!)])));
  }
  // Um motivo pode chegar sem o ponto que tem quando aparece sozinho.
  return messages[`${text}.`]?.slice(0, -1) ?? text;
}

/** Um texto do backend no idioma da tela. O que não é conhecido, como um erro do Windows, passa como veio. */
export const fromBackend = (text: string) => (language() === "pt" ? text : english(text));
