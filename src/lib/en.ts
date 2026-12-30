/**
 * Os textos da tela em inglês. A chave é o texto em português, como aparece no código.
 * `{nome}` é preenchido na hora; `*assim*` fica em destaque e `[assim]` vira link (`rich.tsx`).
 * Os avisos que vêm do backend ficam em `backend.ts`.
 */
export const en = {
  // Abertura
  "O NewzStudio não abriu seus dados": "NewzStudio couldn't open your data",
  "Nada foi apagado. Feche outros programas que usem o arquivo e tente de novo.":
    "Nothing was deleted. Close any other program that may be using the file and try again.",
  "Tentar de novo": "Try again",
  "Se continuar assim, volte para uma cópia:": "If it keeps happening, go back to a backup:",
  "Esta tela parou de responder": "This screen stopped responding",
  "Seus dados estão salvos. Detalhe técnico: {detail}": "Your data is saved. Technical detail: {detail}",
  "Recarregar": "Reload",
  "Algo deu errado. Tente de novo.": "Something went wrong. Try again.",

  // Menu
  "Principal": "Main",
  "Canais": "Channels",
  "Publicar": "Publish",
  "Calendário": "Calendar",
  "Visão geral": "Overview",
  "Ideias": "Ideas",
  "Produção": "Production",
  "Projetos": "Projects",
  "Configurações": "Settings",
  "Buscar": "Search",
  "enviando, {percent}%": "uploading, {percent}%",

  // Palavras que se repetem
  "Cancelar": "Cancel",
  "Fechar": "Close",
  "Voltar": "Back",
  "Salvar": "Save",
  "Excluir": "Delete",
  "Excluir {title}": "Delete {title}",
  "Excluir {title}?": "Delete {title}?",
  "Abrir {title}": "Open {title}",
  "Desfazer": "Undo",
  "Mudar": "Change",
  "Trocar": "Change",
  "Mostrar": "Show",
  "Hoje": "Today",
  "Sim": "Yes",
  "Não": "No",
  "Nome": "Name",
  "Título": "Title",
  "Descrição": "Description",
  "Canal": "Channel",
  "Arquivo": "File",
  "Dia": "Date",
  "Horário": "Time",
  "Studio": "Studio",
  "{count} de {total}": "{count} of {total}",
  "{day} às {time}": "{day} at {time}",
  "vídeo": "video",
  "vídeos": "videos",
  "projeto": "project",
  "projetos": "projects",
  "palavra": "word",
  "palavras": "words",
  "tag": "tag",
  "tags": "tags",

  // Conectar
  "Conectar ao YouTube": "Connect to YouTube",
  "Preparar o acesso ao YouTube": "Set up access to YouTube",
  "“{channel}” está conectado, mas faltou uma permissão. Conecte de novo e marque todas.":
    "“{channel}” is connected, but a permission is missing. Reconnect and select them all.",
  "“{channel}” está conectado.": "“{channel}” is connected.",
  "Termine na página do Google, no navegador. Esta janela fecha sozinha quando o canal estiver conectado.":
    "Finish on the Google page in your browser. This window closes by itself once the channel is connected.",
  "A página do Google vai abrir no navegador. Lá, faça assim:": "The Google page will open in your browser. There:",
  "Com as permissões, o NewzStudio pode gerenciar o canal. Hoje ele só envia os vídeos que você confirmar e os coloca nas playlists. Não muda nem apaga nada do que já está lá.":
    "These permissions let NewzStudio manage the channel. Today it only uploads the videos you confirm and adds them to playlists. It doesn't change or delete anything that's already there.",
  "O NewzStudio nunca vê sua senha. Ele usa os Serviços de API do YouTube.":
    "NewzStudio never sees your password. It uses YouTube API Services.",
  "Privacidade": "Privacy",
  "Termos do YouTube": "YouTube Terms",
  "Política do Google": "Google Policy",
  "Esperando o Google": "Waiting for Google",
  "Parar": "Stop",
  "Abrir a página do Google": "Open the Google page",
  "Entre na sua conta e escolha o canal *{channel}*.": "Sign in to your account and choose the channel *{channel}*.",
  "Entre na sua conta e escolha o canal.": "Sign in to your account and choose the channel.",
  "Se aparecer “O Google não verificou este app”, clique em *Avançado* e em *Acessar (não seguro)*, ou em *Continuar*.":
    "If you see “Google hasn't verified this app”, click *Advanced* and then *Go to… (unsafe)*, or *Continue*.",
  "O aviso é esperado, porque a credencial é sua: confira se o e-mail mostrado é o de quem a criou.":
    "The warning is expected, because the credential is your own: check that the email shown belongs to whoever created it.",
  "Marque *todas as permissões* e confirme.": "Select *all the permissions* and confirm.",
  "Usar outra credencial": "Use another credential",
  "O login usa a credencial do Google que você escolheu.": "Signing in uses the Google credential you chose.",
  "Trocar credencial": "Change credential",
  "Apagar credencial": "Delete credential",
  "Apagar a credencial?": "Delete the credential?",
  "Apagar": "Delete",
  "Os canais conectados precisarão entrar de novo com outra credencial.":
    "Connected channels will need to sign in again with another credential.",
  "Para conectar um canal, será preciso escolher o arquivo de novo.":
    "To connect a channel, you'll need to choose the file again.",
  "O Google pede que cada aplicativo se identifique com uma credencial. Você cria a sua uma vez, de graça, em uns 10 minutos.":
    "Google asks every app to identify itself with a credential. You create yours once, for free, in about 10 minutes.",
  "Abra o [Google Cloud] e crie um projeto com qualquer nome.":
    "Open [Google Cloud] and create a project with any name.",
  "Na busca do alto da página, procure *YouTube Data API v3* e clique em *Ativar*.":
    "In the search box at the top of the page, find *YouTube Data API v3* and click *Enable*.",
  "Procure *Google Auth Platform*, comece a configuração, preencha o nome e o e-mail e escolha *Externo*.":
    "Find *Google Auth Platform*, start the setup, fill in the name and email, and choose *External*.",
  "Em *Público-alvo*, *Usuários de teste*, adicione o e-mail da conta de cada canal. Sem isso, o Google bloqueia o login.":
    "Under *Audience*, *Test users*, add the email of each channel's account. Without this, Google blocks the sign-in.",
  "Em *Clientes*, crie um cliente do tipo *App para computador* e baixe o arquivo JSON.":
    "Under *Clients*, create a client of type *Desktop app* and download the JSON file.",
  "Escolha esse arquivo aqui embaixo. Depois pode apagar: ele fica guardado no cofre de senhas do computador.":
    "Choose that file below. You can delete it afterwards: it's kept in this computer's password vault.",
  "Com o projeto em teste, o login vence a cada 7 dias. Para não vencer, publique o projeto em Público-alvo.":
    "While the project is in testing, the sign-in expires every 7 days. To avoid that, publish the project under Audience.",
  "Agora não": "Not now",
  "Escolher o arquivo": "Choose the file",

  // Privacidade
  "O NewzStudio não tem servidor, conta própria, anúncios nem rastreamento. Quem o criou não recebe nada do que você faz aqui.":
    "NewzStudio has no server, no account of its own, no ads and no tracking. Its creators receive nothing of what you do here.",
  "Vídeos, textos e datas ficam só neste computador.": "Videos, texts and dates stay on this computer only.",
  "O aplicativo só conversa com o Google e o YouTube, e só depois que você conecta um canal.":
    "The app only talks to Google and YouTube, and only after you connect a channel.",
  "Para isso, ele lê o nome, a foto e o identificador do canal e a situação dos vídeos que você enviou por aqui. Ele não lê comentários, inscritos nem estatísticas.":
    "To do that, it reads the channel's name, photo and ID, and the status of the videos you uploaded from here. It doesn't read comments, subscribers or statistics.",
  "Ele também lê o nome das suas playlists e coloca nelas os vídeos que você marcar. A permissão de gerenciar o canal deixaria fazer mais, mas nada além disso é criado, mudado ou apagado nele.":
    "It also reads the names of your playlists and adds the videos you choose to them. The permission to manage the channel would allow more, but nothing else is created, changed or deleted there.",
  "A autorização e a credencial ficam no cofre de senhas do sistema. Elas não entram nas cópias nem na exportação.":
    "The authorization and the credential stay in the system's password vault. They're never included in backups or exports.",
  "Desconectar um canal apaga a autorização daqui e pede ao Google para cancelá-la.":
    "Disconnecting a channel deletes the authorization from here and asks Google to revoke it.",
  "O envio usa os Serviços de API do YouTube e segue os [Termos do YouTube] e a [Política de Privacidade do Google]. Você também pode tirar o acesso na [página de permissões da sua conta].":
    "Uploads use YouTube API Services and follow the [YouTube Terms of Service] and the [Google Privacy Policy]. You can also remove access on your [account's permissions page].",

  // Cópias de segurança
  "Cópias de segurança": "Backups",
  "O aplicativo guarda uma cópia por dia, ao abrir, e mantém as 10 mais recentes.":
    "The app saves one backup a day, when it opens, and keeps the 10 most recent.",
  "Estragada": "Damaged",
  "feita antes de uma troca": "made before a replacement",
  "Restaurar": "Restore",
  "Restaurar a cópia de {when}": "Restore the backup from {when}",
  "Apagar a cópia de {when}": "Delete the backup from {when}",
  "Apagar a cópia de {when}?": "Delete the backup from {when}?",
  "Apagar cópia": "Delete backup",
  "Mostrar menos": "Show less",
  "Mostrar todas ({count})": "Show all ({count})",
  "Essa cópia não volta. O que está no aplicativo agora e as outras cópias não mudam.":
    "This backup can't be recovered. What's in the app now and the other backups don't change.",
  "Voltar para a cópia de {when}?": "Go back to the backup from {when}?",
  "Vídeos, projetos, canais e configurações voltam a ser como estavam. O que existe agora é guardado antes, então dá para desfazer.":
    "Videos, projects, channels and settings go back to how they were. What you have now is saved first, so you can undo this.",
  "A cópia de segurança de hoje não foi feita. {reason}": "Today's backup wasn't made. {reason}",
  "Cópia restaurada": "Backup restored",
  "Dados importados": "Data imported",
  "Exportado em “{name}”.": "Exported to “{name}”.",

  // Arrastar arquivos
  "Feche esta janela antes de soltar o arquivo.": "Close this window before dropping the file.",
  "Este vídeo já foi para o envio.": "This video has already been sent for upload.",
  "Solte um arquivo só.": "Drop just one file.",
  "Solte para usar como thumbnail": "Drop to use as the thumbnail",
  "Solte para usar neste vídeo": "Drop to use in this video",
  "Abra um vídeo antes de soltar a thumbnail.": "Open a video before dropping the thumbnail.",
  "Conecte um canal antes de soltar o vídeo.": "Connect a channel before dropping the video.",
  "Solte para preparar {count} vídeos": "Drop to prepare {count} videos",
  "Solte para preparar o vídeo": "Drop to prepare the video",
  "{count} vídeos na lista. Abra cada um para preencher.": "{count} videos added to the list. Open each one to fill it in.",

  // Tela final
  "Tela final e cards": "End screen and cards",
  "Só dá para colocar pelo YouTube Studio.": "These can only be added in YouTube Studio.",
  "Como colocar": "How to add",
  "Vídeos feitos para crianças não aceitam tela final nem cards.": "Videos made for kids can't have end screens or cards.",
  "Este vídeo tem menos de 25 segundos, então o YouTube não aceita tela final nele.":
    "This video is shorter than 25 seconds, so YouTube doesn't allow an end screen on it.",
  "O YouTube não deixa nenhum aplicativo mexer nestas duas coisas. No Studio, leva menos de um minuto:":
    "YouTube doesn't let any app change these two things. In Studio, it takes less than a minute:",
  "Abra o vídeo pelo botão abaixo e clique em *Editor*, no menu da esquerda.":
    "Open the video with the button below and click *Editor* in the left menu.",
  "Em *Tela final*, clique em Aplicar modelo ou escolha outro vídeo, uma playlist ou o botão de inscrição. Ela aparece nos últimos 5 a 20 segundos.":
    "Under *End screen*, apply a template or choose another video, a playlist or the subscribe button. It shows in the last 5 to 20 seconds.",
  "Em *Cards de informação*, coloque até 5 links para vídeos, playlists ou canais.":
    "Under *Info cards*, add up to 5 links to videos, playlists or channels.",
  "Clique em *Salvar*, no alto da página.": "Click *Save* at the top of the page.",
  "Abrir no YouTube Studio": "Open in YouTube Studio",

  // Vídeo novo
  "Novo vídeo": "New video",
  "Novo vídeo em {day}": "New video on {day}",
  "Novo vídeo para {channel}": "New video for {channel}",
  "Crie um canal primeiro": "Create a channel first",
  "Todo vídeo pertence a um canal.": "Every video belongs to a channel.",
  "Ir para Canais": "Go to Channels",
  "Vai ficar “{title}”": "It will be “{title}”",
  "Etapa": "Stage",
  "Projeto": "Project",
  "Sem projeto": "No project",
  "Dia planejado": "Planned date",
  "Tipo de vídeo": "Video type",
  "Criar vídeo": "Create video",

  // Padrão do canal
  "Padrão do canal": "Channel defaults",
  "Padrão de {channel}": "Defaults for {channel}",
  "O começo e o fim somam até {max} caracteres, para sobrar lugar para o resto.":
    "The beginning and the end can add up to {max} characters, to leave room for the rest.",
  "Os vídeos novos deste canal já vêm assim. Em cada um, você ainda pode mudar o que quiser.":
    "New videos on this channel start like this. You can still change anything in each one.",
  "Vídeo longo": "Long video",
  "Short": "Short",
  "Live": "Live",
  "Começo do título": "Beginning of the title",
  "Ex.: Aula |": "E.g. Lesson |",
  "Fim do título": "End of the title",
  "Ex.: #estudo": "E.g. #study",
  "Fica assim: *{title}*": "It looks like this: *{title}*",
  "Nome do vídeo": "Video name",
  "Links, redes sociais, créditos: o que você repete em todo vídeo.":
    "Links, social media, credits: whatever you repeat in every video.",
  "Horários para publicar": "Publishing times",
  "Horário {number}": "Time {number}",
  "Tirar o horário {time}": "Remove the time {time}",
  "Viram botões na hora de agendar: um clique marca o próximo livre.":
    "They become buttons when you schedule: one click picks the next free slot.",
  "Quem pode ver": "Who can watch",
  "Os vídeos são feitos para crianças?": "Are the videos made for kids?",
  "Perguntar sempre": "Always ask",
  "Mais opções": "More options",
  "Tags": "Tags",
  "Separe por vírgula.": "Separate with commas.",
  "Separe por vírgula. {count} de 500": "Separate with commas. {count} of 500",
  "Usar também no vídeo que ainda não foi enviado": "Also use it in the video that hasn't been uploaded yet",
  "Usar também nos {count} vídeos que ainda não foram enviados":
    "Also use it in the {count} videos that haven't been uploaded yet",
  "Os textos que você já escreveu continuam lá.": "Anything you've already written stays.",
  "Salvar padrão": "Save defaults",

  // Publicar um vídeo
  "Com este modelo, a descrição passa do limite do YouTube.": "With this template, the description goes over YouTube's limit.",
  "Este vídeo é feito para crianças?": "Is this video made for kids?",
  "A lei exige a resposta. Se for sim, o YouTube desliga comentários e notificações.":
    "The law requires an answer. If it is, YouTube turns off comments and notifications.",
  "Tem cena que parece real, mas foi criada ou alterada, por exemplo com IA":
    "Has realistic scenes that were created or altered, for example with AI",
  "Tela final e cards só existem no YouTube Studio. Depois do envio, aparece aqui um atalho para colocar.":
    "End screens and cards only exist in YouTube Studio. After the upload, a shortcut to add them shows up here.",
  "Tudo pronto para enviar.": "Ready to upload.",
  "Conectar de novo": "Reconnect",
  "Conectar canal": "Connect channel",
  "Enviar": "Upload",
  "Enviar ao YouTube": "Upload to YouTube",
  "Enviar ao YouTube?": "Upload to YouTube?",
  "Quem vê": "Who can watch",
  "Vira público {when}, sozinho.": "Goes public {when}, on its own.",
  "Crianças": "Kids",
  "Feito para crianças": "Made for kids",
  "Não é feito para crianças": "Not made for kids",
  "Playlists": "Playlists",
  "Nenhuma das marcadas está mais no canal": "None of the selected ones are on the channel anymore",
  "Qualquer pessoa vai poder ver este vídeo, e quem é inscrito pode ser avisado.":
    "Anyone will be able to watch this video, and subscribers may be notified.",
  "Ao enviar, você confirma que o vídeo segue os [Termos de Serviço do YouTube], incluindo as Diretrizes da Comunidade, e respeita os direitos autorais e a privacidade de outras pessoas.":
    "By uploading, you confirm that the video follows the [YouTube Terms of Service], including the Community Guidelines, and respects other people's copyright and privacy.",
  "Enviar e publicar": "Upload and publish",
  "Enviar e agendar": "Upload and schedule",
  "Enviar como {visibility}": "Upload as {visibility}",
  "Escolher o arquivo do vídeo": "Choose the video file",
  "ou solte ele em qualquer lugar da janela": "or drop it anywhere in the window",
  "Sem prévia para este formato. O envio funciona normalmente.": "No preview for this format. The upload works as usual.",
  "Com mais de 15 minutos, o canal precisa ter o telefone confirmado no YouTube.":
    "For videos over 15 minutes, the channel needs a verified phone number on YouTube.",
  "Trocar vídeo": "Change video",
  "Thumbnail": "Thumbnail",
  "Thumbnail escolhida": "Chosen thumbnail",
  "Tirar thumbnail": "Remove thumbnail",
  "Nenhuma foi escolhida": "None was chosen",
  "JPG ou PNG, opcional": "JPG or PNG, optional",
  "Agendar para": "Schedule for",
  "Mudar horários": "Change times",
  "Escolher meus horários": "Choose my times",
  "Essa data já passou.": "This date is in the past.",
  "Tirar a data": "Remove the date",
  "O YouTube publica nesse horário, mesmo com o computador desligado.":
    "YouTube publishes at this time, even if your computer is off.",
  "Aparece só no seu calendário. Para o YouTube publicar sozinho, escolha Agendado.":
    "Only shows in your calendar. To have YouTube publish it on its own, choose Scheduled.",
  "Usar modelo:": "Use template:",

  // Quem vê e categorias
  "Privado": "Private",
  "Só você vê. Dá para publicar depois pelo YouTube Studio.": "Only you can watch. You can publish it later in YouTube Studio.",
  "Não listado": "Unlisted",
  "Só quem tem o link vê. Não aparece no canal nem na busca.":
    "Only people with the link can watch. It doesn't show on the channel or in search.",
  "Público": "Public",
  "Todo mundo vê assim que o YouTube terminar de processar.": "Everyone can watch as soon as YouTube finishes processing.",
  "Agendado": "Scheduled",
  "Fica privado e o YouTube publica sozinho no dia e horário abaixo.":
    "Stays private until YouTube publishes it on the date and time below.",
  "Categoria": "Category",
  "Automóveis": "Autos & Vehicles",
  "Animais": "Pets & Animals",
  "Ciência e tecnologia": "Science & Technology",
  "Comédia": "Comedy",
  "Educação": "Education",
  "Entretenimento": "Entertainment",
  "Esportes": "Sports",
  "Filmes e animação": "Film & Animation",
  "Causas sociais": "Nonprofits & Activism",
  "Instruções e estilo": "Howto & Style",
  "Jogos": "Gaming",
  "Música": "Music",
  "Notícias e política": "News & Politics",
  "Pessoas e blogs": "People & Blogs",
  "Viagens e eventos": "Travel & Events",
  "Idioma do vídeo": "Video language",

  // Playlists
  "Playlist que saiu do canal": "Playlist no longer on the channel",
  "Atualizar": "Refresh",
  "Este canal ainda não tem playlists. Crie no YouTube e clique em Atualizar.":
    "This channel has no playlists yet. Create one on YouTube and click Refresh.",
  "Falta uma permissão do Google para usar as playlists do canal.":
    "A Google permission is missing to use the channel's playlists.",
  "Conecte o canal ao YouTube para ver as playlists dele.": "Connect the channel to YouTube to see its playlists.",
  "Permitir playlists": "Allow playlists",

  // O que falta e em que pé está
  "Falta {list}": "You still need to {list}",
  "escolher o arquivo do vídeo": "choose the video file",
  "tirar os sinais < e > do título e da descrição": "remove the < and > signs from the title and description",
  "responder se é para crianças": "say if it's made for kids",
  "escolher o dia e o horário": "choose the date and time",
  "marcar um horário com pelo menos 15 minutos de folga": "pick a time at least 15 minutes from now",
  "conectar o canal ao YouTube": "connect the channel to YouTube",
  "conectar o canal de novo": "reconnect the channel",
  "permitir as playlists ou desmarcar todas": "allow playlists or clear them all",
  "A publicar": "To publish",
  "Esperando a vez": "Waiting in line",
  "Começando…": "Starting…",
  "Pausado": "Paused",
  "Cancelado": "Canceled",
  "Não está mais no YouTube": "No longer on YouTube",
  "Público no YouTube": "Public on YouTube",
  "Publica {when}": "Goes public {when}",
  "Chegou. O YouTube está processando": "Uploaded. YouTube is processing it",
  "No YouTube, não listado": "On YouTube, unlisted",
  "No YouTube, privado": "On YouTube, private",
  "Esperando o YouTube confirmar": "Waiting for YouTube to confirm",
  "menos de 1 min": "less than 1 min left",
  "faltam {time}": "{time} left",
  "Este arquivo está em pé e tem até 3 minutos: o YouTube vai mostrar como Short.":
    "This file is vertical and up to 3 minutes long: YouTube will show it as a Short.",
  "Este arquivo está deitado: o YouTube vai mostrar como vídeo comum, não como Short.":
    "This file is horizontal: YouTube will show it as a regular video, not as a Short.",
  "Este arquivo tem mais de 3 minutos: o YouTube vai mostrar como vídeo comum, não como Short.":
    "This file is longer than 3 minutes: YouTube will show it as a regular video, not as a Short.",
  "título": "title",
  "descrição": "description",
  "a resposta sobre crianças": "the answer about kids",
  "Cada tag aceita até {max} caracteres.": "Each tag can have up to {max} characters.",
  "As tags passaram do limite de {max} caracteres do YouTube.": "The tags go over YouTube's limit of {max} characters.",

  // Etapas
  "Ideia": "Idea",
  "Roteiro": "Script",
  "Gravação": "Recording",
  "Edição": "Editing",
  "Revisão": "Review",
  "Pronto": "Ready",
  "Enviado": "Uploaded",
  "Publicado": "Published",

  // Um envio
  "Parando…": "Stopping…",
  "Andamento do envio": "Upload progress",
  "Pausar envio": "Pause upload",
  "Continuar": "Resume",
  "Cancelar envio": "Cancel upload",
  "Tirar da lista": "Remove from the list",
  "Repetir {parts}": "Retry {parts}",
  "Ver": "Watch",
  "Excluir {title} daqui": "Delete {title} from here",
  "Cancelar este envio?": "Cancel this upload?",
  "Continuar enviando": "Keep uploading",
  "O que já foi enviado é descartado. O vídeo e o texto continuam aqui, e dá para enviar de novo do começo.":
    "What was already uploaded is discarded. The video and its text stay here, and you can upload it again from the start.",
  "Há um envio em andamento. Feche de novo para sair: ele fica pausado e continua quando você voltar.":
    "An upload is in progress. Close again to exit: it pauses and resumes when you come back.",
  "Não deu para salvar tudo. Feche de novo para sair mesmo assim.":
    "Not everything could be saved. Close again to exit anyway.",

  // Busca
  "Buscar vídeos": "Search videos",
  "Nenhum vídeo ainda.": "No videos yet.",
  "Nada encontrado. Tente outra palavra ou só um pedaço dela.": "Nothing found. Try another word, or just part of it.",
  "Título, ideia ou roteiro": "Title, idea or script",
  "Título ou anotação": "Title or note",
  "Mexidos por último": "Recently changed",
  "Vídeos encontrados": "Videos found",
  "Anotação": "Note",
  "Mostrando {count} de {total}.": "Showing {count} of {total}.",

  // Tarefas
  "Tarefas": "Tasks",
  "Tarefas ({count})": "Tasks ({count})",
  "Nova tarefa": "New task",
  "Prazo da tarefa": "Task due date",
  "Adicionar tarefa": "Add task",
  "Nenhuma tarefa aberta.": "No open tasks.",
  "Excluir tarefa {title}": "Delete task {title}",

  // Lixeira
  "Lixeira": "Trash",
  "Abrir lixeira": "Open trash",
  "A lixeira está vazia": "The trash is empty",
  "Um vídeo excluído fica aqui por 30 dias, com o texto e as tarefas.":
    "A deleted video stays here for 30 days, with its text and tasks.",
  "Um vídeo excluído fica guardado por 30 dias, para dar para voltar atrás.":
    "A deleted video is kept for 30 days, in case you change your mind.",
  "Cada vídeo fica aqui por 30 dias e depois some. Excluir aqui não apaga o arquivo do computador.":
    "Each video stays here for 30 days and then goes away. Deleting it here doesn't delete the file from your computer.",
  "Também não apaga do YouTube: para apagar lá, abra o vídeo no YouTube Studio.":
    "It doesn't delete it from YouTube either: to do that, open the video in YouTube Studio.",
  "Excluído {day}": "Deleted {day}",
  "Excluído {day}, mas continua no YouTube": "Deleted {day}, but still on YouTube",
  "Abrir {title} no YouTube Studio": "Open {title} in YouTube Studio",
  "Recuperar": "Restore",
  "Recuperar {title}": "Restore {title}",
  "Apagar {title} de vez": "Delete {title} for good",
  "Apagar {title} de vez?": "Delete {title} for good?",
  "Apagar de vez": "Delete for good",
  "Esvaziar lixeira": "Empty trash",
  "O texto, as tarefas e o histórico de envio somem daqui e não voltam. O arquivo no computador e o que está no YouTube não mudam.":
    "The text, tasks and upload history are gone from here for good. The file on your computer and what's on YouTube don't change.",
  "“{title}” foi para a lixeira.": "“{title}” was moved to the trash.",
  "“{title}” foi para a lixeira. No YouTube, ele continua.": "“{title}” was moved to the trash. It's still on YouTube.",

  // Editor
  "Vídeo {title}": "Video {title}",
  "Vai para a lixeira. O arquivo e o que está no YouTube não mudam.":
    "Goes to the trash. The file and what's on YouTube don't change.",
  "Depois do envio, mude pelo YouTube Studio.": "After the upload, change it in YouTube Studio.",
  "Seção": "Section",
  "Anotações": "Notes",
  "Só para você: não vai para o YouTube.": "Just for you: it doesn't go to YouTube.",
  "O que faz alguém clicar e ficar até o fim?": "What makes someone click and stay until the end?",
  "{words}, cerca de {time} de fala": "{words}, about {time} of speech",
  "Salvando…": "Saving…",
  "Salvo": "Saved",
  "Não salvo": "Not saved",

  // Leitor de tela, ao arrastar
  "Enter abre o vídeo. Na Produção, Alt com as setas para os lados muda a etapa.":
    "Enter opens the video. In Production, Alt with the left and right arrows changes the stage.",
  "Vídeo selecionado.": "Video picked up.",
  "Vídeo solto.": "Video dropped.",
  "Movimento cancelado.": "Move canceled.",
  "cartão": "card",

  // Calendário
  "Mês anterior": "Previous month",
  "Semana anterior": "Previous week",
  "Próximo mês": "Next month",
  "Próxima semana": "Next week",
  "Período": "Period",
  "Mês": "Month",
  "Semana": "Week",
  "Ver mais {count} em {day}": "See {count} more on {day}",
  "Vídeos sem data": "Videos with no date",
  "Sem data": "No date",
  "Vídeos sem data ficam aqui. Arraste um até o dia, ou de volta para tirar a data.":
    "Videos with no date stay here. Drag one onto a day, or back here to remove the date.",

  // Canais
  "Clique em um canal para mudar o nome, a cor e o que já vem pronto nos vídeos.":
    "Click a channel to change its name, its color and what comes ready in its videos.",
  "Arraste para mudar a ordem.": "Drag to change the order.",
  "Criar sem conectar": "Create without connecting",
  "Todos os canais": "All channels",
  "Nenhum canal ainda": "No channels yet",
  "Conecte o seu para enviar vídeos. Para só planejar, crie um sem conectar.":
    "Connect yours to upload videos. To only plan, create one without connecting.",
  "Novo canal": "New channel",
  "Editar canal": "Edit channel",
  "Excluir canal": "Delete channel",
  "Salvar canal": "Save channel",
  "Criar canal": "Create channel",
  "{channel} foi para a posição {place} de {total}.": "{channel} moved to position {place} of {total}.",
  "Mudar a ordem de {channel}": "Change the order of {channel}",
  "Arraste ou use as setas para cima e para baixo": "Drag, or use the up and down arrows",
  "Conectado": "Connected",
  "A autorização venceu": "Authorization expired",
  "Não conectado": "Not connected",
  "falta uma permissão": "a permission is missing",
  "Publicar em {channel}": "Publish on {channel}",
  "Conectar": "Connect",
  "Este canal ainda não está ligado ao YouTube.": "This channel isn't linked to YouTube yet.",
  "Conectado ao YouTube": "Connected to YouTube",
  "Conectado, mas falta uma permissão": "Connected, but a permission is missing",
  "Desconectar": "Disconnect",
  "Desconectar “{channel}”?": "Disconnect “{channel}”?",
  "O aplicativo perde o acesso ao canal e apaga a autorização. Os vídeos que já estão no YouTube não mudam.":
    "The app loses access to the channel and deletes the authorization. Videos already on YouTube don't change.",
  "Canal desconectado.": "Channel disconnected.",
  "Desconectado daqui, mas o Google não respondeu. Tire o acesso também na página de permissões da sua conta.":
    "Disconnected here, but Google didn't respond. Remove the access on your account's permissions page too.",
  "Sigla": "Initials",
  "Cor": "Color",
  "Assunto": "Topic",
  "Jogos, aulas, música…": "Games, lessons, music…",
  "O que vai neste canal": "What goes on this channel",
  "O padrão e os modelos dele também serão apagados.": "Its defaults and templates will be deleted too.",
  "O padrão e os modelos dele também serão apagados, e a autorização do YouTube é cancelada.":
    "Its defaults and templates will be deleted too, and the YouTube authorization is revoked.",
  "Um canal com vídeos aqui não pode ser excluído. No YouTube, nada muda.":
    "A channel with videos here can't be deleted. Nothing changes on YouTube.",

  // Grupos
  "Novo grupo": "New group",
  "Grupo": "Group",
  "Grupo {group}": "Group {group}",
  "Renomear grupo": "Rename group",
  "Renomear grupo {group}": "Rename group {group}",
  "Excluir grupo": "Delete group",
  "Excluir grupo {group}": "Delete group {group}",
  "Excluir o grupo {group}?": "Delete the group {group}?",
  "Nenhum canal neste grupo.": "No channels in this group.",
  "Sem grupo": "No group",
  "Os canais dele continuam aqui, só ficam sem grupo.": "Its channels stay here, just without a group.",
  "Nome do grupo": "Group name",
  "Criar grupo": "Create group",

  // Padrão e modelos, na janela do canal
  "Vídeos longos": "Long videos",
  "Shorts": "Shorts",
  "Padrão dos vídeos": "Video defaults",
  "Título, descrição, horários e o que mais se repete já vêm prontos em cada vídeo novo.":
    "Title, description, times and anything else you repeat come ready in every new video.",
  "Nada ainda": "Nothing yet",
  "Modelos de descrição": "Description templates",
  "Novo modelo": "New template",
  "Guarde aqui a descrição, os links e os créditos que se repetem nos vídeos deste canal.":
    "Keep the description, links and credits you repeat in this channel's videos here.",
  "Excluir modelo {name}": "Delete template {name}",
  "Modelo": "Template",
  "Editar modelo": "Edit template",
  "Nome do modelo": "Template name",
  "Links": "Links",
  "Créditos": "Credits",
  "Salvar modelo": "Save template",
  "Criar modelo": "Create template",

  // Visão geral
  "Hoje é {date}. Aqui você vê o que vai sair e o que falta fazer.":
    "Today is {date}. Here's what's coming up and what's left to do.",
  "Com um canal, esta grade mostra o que está marcado para as próximas quatro semanas.":
    "Once you have a channel, this grid shows what's planned for the next four weeks.",
  "Próximas quatro semanas": "Next four weeks",
  "Cada linha é um canal e cada coluna é um dia. Clique em um dia para marcar um vídeo.":
    "Each row is a channel and each column is a day. Click a day to plan a video.",
  "Nada marcado": "Nothing planned",
  "vídeo marcado": "video planned",
  "vídeos marcados": "videos planned",
  "Planejar em {day}": "Plan for {day}",
  "Vídeos por etapa": "Videos by stage",
  "Próximos vídeos": "Upcoming videos",
  "Nada marcado ainda. Os vídeos com data aparecem aqui, do mais próximo ao mais distante.":
    "Nothing planned yet. Videos with a date show up here, soonest first.",
  "Abrir calendário": "Open calendar",
  "Atrasado": "Late",

  // Ideias
  "Anote agora, desenvolva depois.": "Write it down now, develop it later.",
  "Um bloco de notas para os vídeos que você ainda vai gravar.": "A notepad for the videos you haven't recorded yet.",
  "Toda ideia pertence a um canal.": "Every idea belongs to a channel.",
  "Escreva a ideia e aperte Enter": "Write the idea and press Enter",
  "Nova ideia": "New idea",
  "Guardar": "Save",
  "Escreva a ideia do vídeo ali em cima. Ela fica guardada só aqui, para você não esquecer.":
    "Write the video idea above. It's saved only here, so you don't forget it.",
  "Clique na ideia para anotar os detalhes.": "Click the idea to write down the details.",
  "Quando o vídeo estiver gravado, clique em *Já gravei*. Ele vai para a tela Publicar.":
    "Once the video is recorded, click *Recorded*. It moves to the Publish screen.",
  "ideia guardada": "saved idea",
  "ideias guardadas": "saved ideas",
  "“{title}” foi para o roteiro.": "“{title}” moved to the script stage.",
  "Roteirizar": "Write script",
  "Já gravei": "Recorded",

  // Produção e projetos
  "Mostrar canais": "Show channels",
  "Um projeto, vários vídeos: reaproveite a ideia, não o vídeo inteiro.":
    "One project, many videos: reuse the idea, not the whole video.",
  "Novo projeto": "New project",
  "Nenhum projeto ainda": "No projects yet",
  "Um jogo, uma viagem ou uma série pode virar um vídeo diferente em cada canal.":
    "A game, a trip or a series can become a different video on each channel.",
  "Editar projeto": "Edit project",
  "Excluir projeto": "Delete project",
  "Excluir este projeto?": "Delete this project?",
  "Os vídeos de “{project}” continuam nos canais, só deixam de fazer parte do projeto.":
    "The videos in “{project}” stay on their channels, they just leave the project.",
  "“{project}” será apagado. Não dá para desfazer.": "“{project}” will be deleted. This can't be undone.",
  "Criar projeto": "Create project",

  // Tela Publicar
  "Todos ({count})": "All ({count})",
  "Vídeos longos ({count})": "Long videos ({count})",
  "Shorts ({count})": "Shorts ({count})",
  "Nenhum Short por aqui.": "No Shorts here.",
  "Nenhum vídeo longo por aqui.": "No long videos here.",
  "Enviando": "Uploading",
  "Para publicar": "To publish",
  "Enviados": "Uploaded",
  "Começar": "Get started",
  "Primeiro, conecte seu canal do YouTube": "First, connect your YouTube channel",
  "Você entra na página do Google e escolhe o canal. Só precisa fazer isso uma vez.":
    "You sign in on the Google page and choose the channel. You only need to do this once.",
  "Adicionar vídeo": "Add video",
  "Conectar outro canal": "Connect another channel",
  "A autorização de “{channel}” venceu. Conecte de novo para enviar.":
    "The authorization for “{channel}” expired. Reconnect to upload.",
  "“{channel}” ainda não está conectado ao YouTube. Dá para preparar o vídeo e conectar depois.":
    "“{channel}” isn't connected to YouTube yet. You can prepare the video and connect later.",
  "Solte o vídeo aqui": "Drop your video here",
  "Pode ser mais de um. Nada vai para o YouTube antes de você conferir.":
    "You can drop more than one. Nothing goes to YouTube before you check it.",
  "Escolher vídeo": "Choose video",
  "Já vêm prontos: {list}.": "Already filled in: {list}.",
  "Título, descrição e horários que se repetem podem vir prontos.":
    "The title, description and times you repeat can come ready.",
  "Agendado para {when}": "Scheduled for {when}",
  "Preencher": "Fill in",
  "Conferir e enviar": "Check and upload",

  // Configurações
  "Tema": "Theme",
  "Do computador": "Same as computer",
  "Claro": "Light",
  "Escuro": "Dark",
  "Idioma": "Language",
  "Planejamento": "Planning",
  "Mostrar roteiro, etapas de produção e projetos": "Show scripts, production stages and projects",
  "Desligar só esconde: os textos continuam guardados.": "Turning this off only hides them: your texts are kept.",
  "A semana começa": "Week starts",
  "No domingo": "On Sunday",
  "Na segunda": "On Monday",
  "Os horários seguem o relógio deste computador. Agora são {time}.": "Times follow this computer's clock. It's {time} now.",
  "Seus dados": "Your data",
  "Tudo fica só neste computador. Exporte para levar a outro ou guardar em outro lugar: o arquivo tem os textos, as datas e os canais. Os arquivos de vídeo, as conexões com o YouTube e a lista de envios não vão junto.":
    "Everything stays on this computer only. Export to take it to another one or keep it somewhere else: the file has your texts, dates and channels. Video files, YouTube connections and the upload list aren't included.",
  "Exportar": "Export",
  "Importar": "Import",
  "Abrir pasta": "Open folder",
  "Sobre": "About",
  "NewzStudio {version}, feito pelo [EMGN Studio]": "NewzStudio {version}, made by [EMGN Studio]",
  "Permissões da sua conta": "Your account's permissions",
  "Importar troca tudo o que está aqui": "Importing replaces everything here",
  "Escolher arquivo": "Choose file",
  "Os dados do arquivo entram no lugar dos atuais, que são guardados antes em uma cópia. Um arquivo com defeito é recusado sem mudar nada.":
    "The data in the file replaces what you have now, which is saved in a backup first. A damaged file is refused without changing anything.",
  "Depois, será preciso conectar os canais ao YouTube de novo.": "Afterwards, you'll need to reconnect your channels to YouTube.",
};
