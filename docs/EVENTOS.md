# Eventos

Todo movimento de trabalho no prédio nasce de um evento. Cada origem é traduzida para o mesmo formato, definido em `shared/events.ts`.

| Campo | Conteúdo |
|---|---|
| `id` | Identificador único; repetido na mesma origem é ignorado |
| `timestamp` | Horário em milissegundos |
| `sessionId` | Sessão do ATLAS |
| `agentId` | Agente, ou vazio se ele não faz parte da empresa |
| `type` | Um dos tipos abaixo |
| `source` | Origem: hooks, histórico, sistema externo ou `demo` |
| `payload` | `title`, `tool`, `detail`, `result`, `taskId`, `approvalId`, `durationMs`, `runId` |
| `historical` | Veio do histórico e não muda o estado atual |

## Tipos e efeito no personagem
| Tipo | Efeito |
|---|---|
| `agent.started`, `task.running`, `tool.started` | Trabalha na mesa |
| `tool.completed`, `tool.failed`, `approval.resolved` | Continua a tarefa aberta |
| `agent.waiting`, `tool.waiting`, `approval.pending` | Aguarda |
| `task.completed`, `task.interrupted`, `agent.idle`, `session.ended` | Fica livre e vai descansar |
| `task.failed` | Mostra erro |
| `agent.disconnected` | Fica desconectado |
| `session.started` | Só registra |

Os eventos são guardados por 180 dias.

## Enviar eventos de outro programa
Copie o endereço em **Receber eventos de outro sistema**, no ATLAS. Ele contém o token da sessão: trate-o como senha.

```powershell
$evento = @{ id = 'pedido-1'; agentKey = 'atendente'; type = 'task.running'; payload = @{ title = 'Registrar pedido'; taskId = 'pedido-1' } } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri 'ENDERECO_COPIADO' -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($evento))
```

- `agentKey` é o identificador do agente, visível no perfil dele.
- `timestamp` é opcional. Aceita um evento ou uma lista de até 500.
- Para encerrar, envie `task.completed` com o mesmo `taskId` e outro `id`.

| Resposta | Significado |
|---|---|
| 204 | Recebido |
| 400 | Formato inválido |
| 403 | Pedido de navegador ou de outro host |
| 404 | Endereço ou token incorreto |
| 413 | Mais de 8 MB |

Se a porta de sempre estiver ocupada, o ATLAS usa a próxima livre e o endereço muda. Nesse caso, copie-o de novo.
