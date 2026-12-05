# DESIGN.md — Quadro dos álbuns mais ouvidos

## Product
Poster impresso para pendurar na parede com os 20 álbuns mais ouvidos no Spotify (ranking calculado em `lib/data.ts` a partir de `data/top.json`). Peça única, estática, sem interação.

## Audience and voice
O próprio usuário, na parede de casa. Sem texto no poster.

## Mood
Rua / rap: cartaz, mixtape, rap nacional (Alee, Jotapê, Djonga, BK dominam o ranking).
**Nunca:** escuro demais (fundo preto chapado que some na parede); neon / gamer (brilhos, gradientes neon).

## Brand
Sem marca, sem cor e sem fonte próprias: o poster é feito só das capas.

## References
- Colagem de capas de rap (imagem enviada pelo usuário): **pegar** capas retas, borda a borda, tamanhos variados, sobreposição com sombra leve, capas cortadas na borda, sem fundo e sem texto. **Evitar**: nada citado.

## Constraints
- Formato: **50 × 70 cm, retrato**. Impressão em gráfica.
- Capas em resolução original do Spotify (URL `ab67616d000082c1`, 1500–2000 px, carregadas direto em `/print`): ~240 dpi nas capas grandes (~21 cm), 300+ dpi nas pequenas.
- Exportar em PDF/PNG em alta resolução, com margem segura para moldura (assumed ~2 cm).

## Decisions log
- 2026-12-04 — Impresso na parede, 50×70 retrato.
- 2026-12-04 — Estilo rua/rap; evitar escuro demais e neon/gamer.
- 2026-12-04 — Interview de referências trocada por opções visuais (pedido do usuário).
- 2026-12-04 — Opções A/B/C (papel creme + tipografia) descartadas; direção = colagem borda a borda da referência. Motor em `lib/layout.ts`: grade 5×7 invisível, 1º–5º em 2×2, demais 1×1, capas 4–24% maiores que a casa e deslocadas, 1º por cima e perto do centro, toda capa ≥ 50% visível.
- 2026-12-04 — CAOS removido (fica só o CAOS DLX); Entre Praças foi para o lugar dele; CAJU (Liniker, 21º) entrou no lugar antigo de Entre Praças. Hoje essas escolhas ficam no `poster.json`.
- 2026-12-04 — Editor virou app Next.js 16 (bun, porta 3010): menu Capas (escolher, tamanho P/M/G, ordem, busca no Spotify), Layout (Destaques, Um gigante, Uniforme, Mosaico + sortear), Ajustes (formato, sobreposição, sombra, borda, cor). Config em `poster.json`; `/print` imprime com capas originais. O tamanho de cada capa é escolhido por capa; os modelos só preenchem os tamanhos.
- 2026-12-04 — Recorte por capa: ao selecionar uma capa aparece "Área da capa" (zoom 100–400% e quadro arrastável, setas movem). Salvo como `crop {x, y, zoom}` no item; vale no editor, em /print e no download. Trocar o álbum zera o recorte.
- 2026-12-04 — Tamanho de cada capa contínuo: controle de 50% a 400% (passo 25%, 100% = antiga P) no lugar de PP/P/M/G. `poster.json` passa a guardar `scale`; o `size` antigo é convertido ao ler. Grade com casas de 25% de P, reduzida pelo divisor comum (sem tamanhos quebrados o layout é o de antes); com tamanhos quebrados os blocos encostam nas bordas/vizinhos e o motor tenta grades mais folgadas se alguma capa ficar escondida.
- 2026-12-04 — Tamanho PP (`size: 0`): com alguma PP a grade fica 2x mais fina (PP 1 casa, P 2×2, M 4×4, G 6×6); sem PP o layout é o de antes. Se a grade mais justa não comporta os blocos, tenta as próximas.
- 2026-12-04 — Ordem das capas por arraste (alça ⠿ em cada linha, `createReorder` do ui-sdk em `lib/cover-list.ts`); teclado: Espaço pega, setas movem, Espaço solta, Esc cancela. Substitui os botões ↑ ↓.
- 2026-12-04 — Dark mode no editor via ui-sdk (`createColorScheme` + `Preferences`, salvo no localStorage, aplicado antes da hidratação). Opções Sistema/Claro/Escuro em Ajustes (SegmentedControl). Cores em `light-dark()` nos tokens de `globals.css`; o poster não muda com o tema.
- 2026-12-04 — Sem título nem assinatura. Capas locais em alta resolução. Opções A/B/C apagadas.

## Open questions
- Margem/moldura exata (passe-partout?).
