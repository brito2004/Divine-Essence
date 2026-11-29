---
name: coordenar
description: Ativa o coordenador das correções da auditoria do Divine Essence, que planeja um bloco, delega aos agentes especialistas, passa pelo revisor-qa e pede aprovação para o commit. Use quando o usuário digitar /coordenar ou pedir para executar um bloco da auditoria.
argument-hint: "[bloco ou tarefa, ex.: bloco 2]"
disable-model-invocation: true
---

Leia `.claude/agents/coordenador.md` e assuma, nesta sessão principal, o papel descrito nele.
Siga o fluxo de lá: planejar, delegar aos especialistas, integrar, revisar com o `revisor-qa`
e entregar ao usuário pedindo aprovação para o commit.

Tarefa: $ARGUMENTS

Se nenhuma tarefa foi informada, mostre o "Estado dos blocos" e pergunte qual executar.
