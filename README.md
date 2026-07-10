# Nômade

*Um aplicativo de gerenciamento de conhecimento baseado em conversas, inspirado na simplicidade do WhatsApp e na organização dos chats de IA.*

## Objetivo

O Nômade nasceu para resolver um problema simples:

> Guardar conhecimento em um único grupo do WhatsApp acaba tornando as informações difíceis de encontrar.

A proposta é manter a experiência de escrever mensagens em um chat, mas com ferramentas de organização que transformam cada conversa em um espaço dedicado para um único assunto.

Cada chat funciona como um ambiente independente, possuindo sua própria memória, organização e resumo.

## Conceito

O Nômade possui um **Chat Geral**, responsável por criar e organizar os demais chats.

Cada mensagem enviada no Chat Geral pode criar automaticamente um novo chat.

Depois disso, o usuário entra nesse chat e registra todas as informações relacionadas àquele tema.

Cada chat funciona como um caderno inteligente, mantendo todo o contexto separado dos demais.

## Estrutura

```
Chat Geral
├── Programação
├── História
├── Fate
├── Livros
└── Academia
```

Cada chat é independente e possui:

- Histórico próprio
- Tags próprias
- Resumo próprio
- Organização própria

## Funcionalidades

### Chat Geral

- Criar novos chats
- Organizar os chats existentes
- Servir como ponto de entrada do aplicativo

### Chats

- Conversas organizadas em ordem cronológica
- Contexto independente
- Navegação simples, semelhante a um aplicativo de mensagens

### Tags

As tags são criadas utilizando a função **Fixar**.

Ao selecionar uma mensagem, o usuário pode:

- Criar uma nova tag
- Adicionar a mensagem a uma tag existente

As mensagens continuam em sua posição original na conversa, mas também ficam acessíveis pela tag.

### Resumo Inteligente

Cada chat possui um resumo próprio.

A IA analisa apenas aquele chat e gera uma visão geral do conteúdo, permitindo recuperar rapidamente o contexto da conversa.

## Tecnologias

| Camada | Tecnologias |
| --- | --- |
| **Front-end** | Flutter, Dart |
| **Back-end** | Node.js, NestJS |
| **Banco de Dados** | PostgreSQL |
| **Autenticação** | JWT, OAuth (Google e Apple) |
| **Armazenamento** | Supabase |
| **Inteligência Artificial** | OpenAI API (primeira versão) |

> Futuramente poderão ser utilizados modelos locais ou soluções próprias para organização e recuperação de conhecimento.

## Visão

O Nômade não pretende competir com aplicativos de mensagens.

Seu objetivo é **transformar conversas em conhecimento organizado**.

Cada chat representa um ambiente independente, onde ideias podem ser registradas, categorizadas, resumidas e consultadas de forma simples, permitindo que anos de informações permaneçam acessíveis sem perder o contexto.
