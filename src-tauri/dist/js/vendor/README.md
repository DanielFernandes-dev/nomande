# Bibliotecas vendorizadas

Estas cópias são servidas localmente para respeitar o CSP (`script-src 'self'`)
e funcionar offline. Não carregue estas bibliotecas por CDN.

## marked

- **Versão:** 18.4.1
- **Licença:** MIT (texto em `marked.LICENSE`)
- **Origem:** pacote npm `marked@18.4.1`, arquivo `lib/marked.esm.js`
- **Arquivo local:** `marked.esm.js` (58.868 bytes)
- **SHA-256:** `3a488bed1b0b13e29306b669ce92ad8cbaac56671d755231b3768affb1507e89`
- **Vendorizado em:** 2026-12-08

## DOMPurify

- **Versão:** 3.5.1
- **Licença:** MPL-2.0 OR Apache-2.0 (textos em `purify.LICENSE` e `purify.LICENSE-MPL`)
- **Origem:** pacote npm `dompurify@3.5.1`, arquivo `dist/purify.es.mjs`
- **Arquivo local:** `purify.esm.js` (89.068 bytes)
- **SHA-256:** `28fc777156fb3fcd565e6cd6521743b8928191517ea795c8a86913bfd1c8b8d7`
- **Vendorizado em:** 2026-12-08

## Atualizações

Ao atualizar, baixe o pacote oficial, copie apenas o build ESM, recalcule o
SHA-256, remova o `sourceMappingURL` quebrado se necessário e rode a suíte
completa (incluindo os testes de XSS). Não edite o conteúdo das bibliotecas.
