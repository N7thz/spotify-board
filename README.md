# spotify-board

Um editor de pôster para imprimir: uma colagem com as capas dos seus álbuns mais ouvidos no Spotify, de ponta a ponta, sem texto.

Feito com Next.js 16, React 19 e [ui-sdk](https://ui-sdk.dev). Roda com o bun.

## Como usar

1. Crie um app no [Spotify for Developers](https://developer.spotify.com/dashboard) com a redirect URI `http://127.0.0.1:3000/callback`. Depois copie o Client ID e o Client Secret para um arquivo `.env`:

   ```
   SPOTIFY_CLIENT_ID="..."
   SPOTIFY_CLIENT_SECRET="..."
   ```

2. Instale as dependências e baixe as suas músicas mais ouvidas:

   ```
   bun install
   bun run fetch
   ```

   O `fetch.mjs` abre o login do Spotify na porta 3000. Ele salva o refresh token em `.spotify-token.json` e grava as músicas mais ouvidas (últimas 4 semanas, 6 meses e todos os tempos) em `data/top.json`.

3. Abra o editor:

   ```
   bun run dev
   ```

   O editor fica em http://127.0.0.1:3010. As alterações só são gravadas no `poster.json` quando você clica em **Salvar** (ou aperta Ctrl+S).

## O editor

**Capas**
- Arraste a alça ⠿ de cada linha para mudar a ordem. Pelo teclado: Espaço pega a capa, as setas movem e Espaço solta.
- Cada capa tem o seu tamanho, de 50% a 400% de uma capa pequena, em passos de 25%.
- Para trocar uma capa, clique nela, no poster ou na lista, e busque qualquer álbum no Spotify. A busca também sugere álbuns do seu ranking.
- **Área da capa:** com zoom de até 400%, você escolhe qual parte da capa aparece.

**Layout**
- Quatro modelos prontos: Destaques, Um gigante, Uniforme e Mosaico.
- O botão de sortear gera outra disposição das capas.

**Ajustes**
- Formato do papel: série A, molduras comuns e quadrados, em retrato ou paisagem.
- Sobreposição entre as capas, sombra, borda e cor de fundo.
- Tema do editor: Sistema, Claro ou Escuro.

**Imprimir e baixar:** a página `/print` mostra o poster no tamanho real do papel, com as capas na resolução original. Dá para imprimir ou baixar em PNG, JPG, WebP ou PDF.

## Estrutura

| Caminho | O que é |
| --- | --- |
| `app/page.tsx` | Editor |
| `app/print/` | Página de impressão e exportação |
| `app/api/search` | Busca de álbuns no Spotify |
| `app/api/config` | Lê e grava o `poster.json` |
| `app/api/img` | Proxy das capas para a exportação |
| `lib/layout.ts` | Motor da colagem: grade, tamanhos, recorte e formatos |
| `lib/data.ts` | Ranking de álbuns e leitura do `poster.json` |
| `components/` | Editor, poster, busca, recorte e lista ordenável |
| `fetch.mjs` | Login no Spotify e download das músicas mais ouvidas |
| `DESIGN.md` | Brief de design e registro de decisões |

Os álbuns são ranqueados assim: cada música vale `101 − posição` no seu top 100, e a pontuação é somada por álbum. Singles com menos de 4 faixas ficam de fora.
