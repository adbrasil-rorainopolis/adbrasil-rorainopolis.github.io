# SGE Mobile — notas de projeto

## Publicação (obrigatório em todo push de feature/fix)

O app é um PWA servido pelo GitHub Pages (`adbrasil-rorainopolis.github.io`).
O service worker **só baixa arquivos novos quando o nome do cache muda** —
push sem bump = usuário continua na versão antiga do cache.

A cada alteração publicada, bumpar a versão nos DOIS lugares (mesmo número):

- `sge/index.html` → `const SGE_VERSAO = 'X.Y.Z';`
- `sge/sw.js` → `const CACHE = 'sge-pwa-vX.Y.Z';`

Versionamento mobile: `2.4.x` (independente do desktop, que usa `2.3.x`).
Commit segue o padrão `Mobile vX.Y.Z - <resumo>`.

## Testes da SIA

Harness: `prototipos/assistente-ia/teste_mobile.html` (no repo raiz).
Motor da SIA: `sge/assistente.js`. Ao alterar o motor, rodar o harness e
conferir contagem `TRUE:`/`FALSE:` antes do push.
