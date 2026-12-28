import { existsSync } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'
import type { ApprovalRequest } from '../shared/types'

/** Caracteres invisíveis ou que invertem o texto poderiam esconder parte de um comando: aparecem como código. */
export const reveal = (s: string) => s.replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\u{e0000}-\u{e007f}]/gu, c => `[U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}]`)
export const MAX_REQUEST = 200_000
const LABEL: Record<string, string> = { command: 'Comando', description: 'Finalidade informada pelo agente', file_path: 'Arquivo', notebook_path: 'Arquivo', content: 'Conteúdo completo', old_string: 'Trecho atual', new_string: 'Trecho novo', replace_all: 'Trocar todas as ocorrências', url: 'Endereço', prompt: 'Instrução', query: 'Busca', pattern: 'Padrão', path: 'Pasta', timeout: 'Tempo limite (ms)', run_in_background: 'Em segundo plano', pagina: 'Página aberta', alvo: 'Onde', elemento: 'Número do elemento', texto: 'Texto a escrever', titulo: 'Nome', horario: 'Todo dia às', pedido: 'O que será feito' }
const FIRST = ['command', 'file_path', 'notebook_path', 'url', 'query', 'old_string', 'new_string', 'content', 'description']

/** Estes pedidos esperam uma resposta escrita ou uma escolha, não um sim ou não. */
export const answerable = (tool: string) => !['AskUserQuestion', 'ExitPlanMode', 'EnterPlanMode'].includes(tool)

/** Tudo o que o agente pediu, sem resumir. Fica só na memória: nunca vai para o banco nem para o log. */
export function describeRequest(tool: string, input: unknown, cwd: string | null): ApprovalRequest {
  const o = input && typeof input === 'object' ? (input as Record<string, unknown>) : { valor: input }
  const keys = [...FIRST.filter(k => k in o), ...Object.keys(o).filter(k => !FIRST.includes(k))]
  let left = MAX_REQUEST, truncated = false
  const fields = keys.map(k => {
    let value = reveal(typeof o[k] === 'string' ? (o[k] as string) : (JSON.stringify(o[k], null, 2) ?? 'vazio'))
    if (value.length > left) { value = value.slice(0, left); truncated = true }
    left -= value.length
    return { key: k, label: LABEL[k] ?? reveal(k), value }
  })
  const file = typeof o.file_path === 'string' ? (isAbsolute(o.file_path) ? o.file_path : cwd ? resolve(cwd, o.file_path) : null) : null
  return { tool: reveal(tool), cwd: cwd && reveal(cwd), fields, note: tool === 'Write' && file && existsSync(file) ? 'Este arquivo já existe e será substituído.' : null, truncated }
}
