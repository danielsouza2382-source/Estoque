# Fechamento de estoque

App para a contagem de fim de noite das bebidas: **estoque molhado** (geladeira) e **estoque seco** (depósito). No final ele monta o texto no formato do grupo, pronto para copiar ou mandar no WhatsApp.

Endereço: https://danielsouza2382-source.github.io/estoque/

## Instalar no celular

- **iPhone:** abra o endereço no Safari, toque em Compartilhar e depois em *Adicionar à Tela de Início*.
- **Android:** abra no Chrome e toque em *Instalar app* (ou nos três pontinhos e depois em *Adicionar à tela inicial*).

Depois de instalado, ele abre em tela cheia e funciona sem internet.

## Como funciona

- **Geladeira:** começa com o padrão de cada bebida (geladeira cheia). Só se mexe no que estiver diferente.
- **Estoque:** começa com os números do último fechamento, em caixas e unidades.
- **Enviar:** texto pronto para o grupo e avisos do que acabou.
- **Ajustes:** colar a mensagem do último fechamento (quando outra pessoa fechou), histórico, itens e padrão da geladeira.

Os dados ficam guardados em cada celular. Até as 6h da manhã, o app ainda conta como a noite anterior.

## Arquivos

- `index.html`: o app inteiro
- `sw.js`: guarda o app para funcionar offline (troque `VERSAO` quando publicar mudanças)
- `manifest.webmanifest` e `icons/`: nome e ícone na tela inicial
