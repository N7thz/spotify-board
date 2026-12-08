# spotify-board

Um editor de pôster para imprimir com os seus álbuns mais ouvidos no Spotify: uma colagem das capas, de ponta a ponta, ou um pôster de um álbum só (tela de player, ficha do disco ou CD na caixa).

Feito com Next.js 16, React 19 e [ui-sdk](https://ui-sdk.dev). Roda com o bun.

## Como usar

1. Crie um app no [Spotify for Developers](https://developer.spotify.com/dashboard) com a redirect URI `http://127.0.0.1:3000/api/auth/callback/spotify`. Depois copie o Client ID e o Client Secret para um arquivo `.env`:

   ```
   SPOTIFY_CLIENT_ID="..."
   SPOTIFY_CLIENT_SECRET="..."
   ```

2. Instale as dependências e baixe as suas músicas mais ouvidas:

   ```
   bun install
   bun run fetch
   ```

   O `fetch.mjs` abre o login do Spotify na porta 3000. Ele salva o token em `.spotify/<id>.json` e grava as músicas mais ouvidas (últimas 4 semanas, 6 meses e todos os tempos) em `data/contas/<id>/top.json`. Rodando de novo, atualiza a conta ativa; `bun run fetch --conta <id>` atualiza outra e `bun run fetch --nova` conecta mais uma.

   Também dá para pular esse passo e conectar a conta pelo próprio editor.

3. Abra o editor:

   ```
   bun run dev
   ```

   O editor fica em http://127.0.0.1:3010. As alterações só são gravadas quando você clica em **Salvar** (ou aperta Ctrl+S).

## O editor

**Tipos de pôster** (menu no meio da barra do topo)
- **Colagem:** as capas lado a lado, em vários tamanhos.
- **Tocando agora:** um álbum como a tela do player, com a música que você mais ouviu dele, na cor da capa.
- **Álbum:** um álbum com a faixa de cores da capa, a lista de faixas, data e duração.
- **Disco:** um álbum como CD, dentro da caixinha de acrílico.
- Os tipos de um álbum mostram a capa nº 1 da lista. As faixas e a data vêm do Spotify e ficam salvas no pôster.

**Pôsteres**
- Dá para ter vários: o nome no canto esquerdo da barra do topo abre o menu com a lista, Novo pôster, Duplicar, Renomear e Apagar.
- Cada pôster fica em `posters/<id>.json` e abre em `/?p=<id>`. Apagar move o arquivo para `posters/.lixeira`.

**Capas**
- Arraste a alça ⠿ de cada linha para mudar a ordem. Pelo teclado: Espaço pega a capa, as setas movem e Espaço solta.
- Cada capa tem o seu tamanho, de PP (50%) a GG (400%), em passos de 25%.
- Arraste a capa no pôster para pô-la em qualquer lugar do quadro. Ela gruda nas linhas de alinhamento (Alt solta livre); com a capa selecionada, as setas também movem.
- Subir e descer camada põe a capa por cima ou por baixo das vizinhas.
- Adicionar, remover ou mudar o tamanho de uma capa não mexe nas outras.
- Para trocar uma capa, clique nela, no poster ou na lista, e busque qualquer álbum no Spotify. A busca também sugere álbuns do seu ranking.
- **Área da capa:** com zoom de até 400%, você escolhe qual parte da capa aparece.
- **Formato:** quadrado, disco ou disco na caixa de acrílico, no pôster todo ou só numa capa.
- **Edições por capa:** brilho, contraste, saturação, preto e branco, tom, inclinação, girar 90°, espelhar, sombra própria e opacidade.

**Layout**
- Quatro modelos prontos na barra do topo: Destaques, Um gigante, Uniforme e Mosaico.
- O botão de sortear gera outra disposição das capas. Os dois rearrumam tudo do zero (dá para desfazer).

**Ajustes**
- Formato do papel: série A, molduras comuns e quadrados, em retrato ou paisagem.
- Passe-partout: informe a medida da moldura e da janela, e a margem sai impressa no tamanho certo.
- Moldura desenhada (fina, galeria, madeira ou dupla), borda e cor de fundo.
- Espaço entre capas, sobreposição, borda e cantos arredondados das capas, sombra.
- Ajustes de imagem no pôster todo e textura (grão, papel ou xerox).

**Contas do Spotify:** o botão redondo no canto direito da barra do topo troca de conta, adiciona outra, atualiza os mais ouvidos e remove. A conta ativa define as sugestões da busca e as capas de um pôster novo.
- O app do Spotify em modo de desenvolvimento só aceita contas cadastradas: no dashboard, abra o app e adicione o nome e o e-mail de cada uma em Settings → User Management.
- A porta 3000 precisa estar livre durante o login.

**Imprimir e baixar:** a página `/print` mostra o poster no tamanho real do papel, com as capas na resolução original. Dá para imprimir ou baixar em PNG, JPG, WebP ou PDF. No Safari os ajustes de imagem não saem no arquivo baixado: use Chrome ou Edge.

## Estrutura

| Caminho | O que é |
| --- | --- |
| `app/page.tsx` | Editor |
| `app/print/` | Página de impressão e exportação |
| `app/api/search` | Busca de álbuns no Spotify |
| `app/api/spotify/` | Login, troca, atualização e remoção de contas |
| `app/api/config` | Lê e grava um pôster (`?p=<id>`) |
| `app/api/album` | Ficha de um álbum: faixas, duração, data e a faixa mais ouvida |
| `app/api/posters` | Lista, cria, renomeia e apaga pôsteres |
| `app/api/img` | Proxy das capas para a exportação |
| `lib/layout.ts` | Motor da colagem: grade, tamanhos, recorte e formatos |
| `lib/scene.ts` | Desenho dos pôsteres de um álbum só (o mesmo no editor, no /print e no download) |
| `lib/disc.ts` | Desenho do disco e da caixa de acrílico |
| `lib/look.ts` | Molduras, passe-partout, ajustes de imagem e texturas |
| `lib/accounts.ts` | Contas do Spotify (usado pelo app e pelo `fetch.mjs`) |
| `lib/data.ts` | Ranking de álbuns da conta ativa e pôsteres |
| `components/` | Editor, poster, menus de pôster e de conta, busca, recorte e lista ordenável |
| `posters/` | Os pôsteres salvos |
| `fetch.mjs` | Mesmo login e download, pelo terminal |
| `DESIGN.md` | Brief de design e registro de decisões |

Os álbuns são ranqueados assim: cada música vale `101 − posição` no seu top 100, e a pontuação é somada por álbum. Singles com menos de 4 faixas ficam de fora.
