# Política de privacidade do NewzStudio

Vale a partir da versão 0.2.4, de 29/12/2026.

O NewzStudio é um programa que roda no seu computador. Ele não tem servidor, conta própria, anúncios nem rastreamento. Quem o criou não recebe nenhum dado seu.

## O que fica no seu computador

- Os textos, datas, tarefas e canais que você cadastra, e onde está cada arquivo de vídeo.
- O nome, a foto e o identificador de cada canal que você conecta, as playlists dele e a situação dos vídeos que você enviou por aqui.
- Os vídeos que você excluir, por 30 dias, na lixeira. Dá para esvaziar antes.
- A credencial e as autorizações do Google, guardadas no cofre de senhas do Windows. Elas não entram nas cópias de segurança nem na exportação.

## O que é enviado, e para quem

O aplicativo usa os **Serviços de API do YouTube**. Ele só conversa com o Google e o YouTube, e só depois que você conecta um canal. Ao confirmar um envio, ele manda o vídeo, a thumbnail e os textos que você preencheu.

São pedidas três permissões. As duas primeiras são obrigatórias:

| Permissão | Para quê |
|---|---|
| Enviar vídeos (`youtube.upload`) | Mandar o vídeo e a thumbnail que você confirmou |
| Ver a conta do YouTube (`youtube.readonly`) | Mostrar o nome do canal, conferir se é o certo e acompanhar o processamento do vídeo |
| Gerenciar a conta do YouTube (`youtube.force-ssl`) | Ler o nome das suas playlists e colocar nelas os vídeos que você enviar |

A terceira é ampla: ela permitiria mudar e apagar vídeos, comentários e playlists. Hoje o aplicativo não faz nada disso e só a usa para as playlists. Se isso mudar, esta página muda antes. Você pode desmarcá-la na página do Google: o envio funciona igual, só sem playlists. Até a versão 0.2.3, ela só era pedida a quem quisesse usar playlists.

O aplicativo não lê comentários, inscritos nem estatísticas, e não divide nada com terceiros.

## Como apagar

- **Desconectar um canal**, em Canais, apaga a autorização daqui e pede ao Google para cancelá-la.
- Você também pode cancelar o acesso em [myaccount.google.com/permissions](https://myaccount.google.com/permissions).
- **Apagar credencial** tira a credencial do cofre. Fica na janela de conectar um canal, em "Usar outra credencial". Até a versão 0.2.2, ficava em Configurações.
- Para apagar o resto, desinstale o aplicativo e exclua a pasta dos dados. O botão **Abrir pasta**, em Configurações, mostra onde ela fica.

## Regras do YouTube e do Google

Ao usar o aplicativo com o YouTube, você concorda com os [Termos de Serviço do YouTube](https://www.youtube.com/t/terms). Veja também os [termos de uso](TERMOS.md) do aplicativo. O tratamento de dados pelo Google segue a [Política de Privacidade do Google](https://policies.google.com/privacy).

O uso das informações recebidas das APIs do Google segue a [Política de Dados do Usuário dos Serviços de API do Google](https://developers.google.com/terms/api-services-user-data-policy), incluindo os requisitos de uso limitado.
