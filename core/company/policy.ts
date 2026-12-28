import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { Autonomy } from '../../shared/types'
import { parseFrontmatter } from '../runtimes/claudeProject'

export interface Verdict { action: 'allow' | 'ask'; /** Regra que a pessoa pode guardar para não ser perguntada de novo. */ rule?: { key: string; label: string } }
const host = (u: unknown) => { try { const x = new URL(String(u)); return /^https?:$/.test(x.protocol) ? x.hostname.toLowerCase() : null } catch { return null } }
const carries = (u: string) => { try { const x = new URL(u); return u.length > 600 ? Infinity : x.search.length + x.hash.length } catch { return Infinity } }
/** Endereços da própria máquina e da rede local nunca são liberados sem perguntar. */
export const isPrivateHost = (h: string) => /^(localhost|.*\.(localhost|local|internal|lan|home|arpa)|0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|\[)/i.test(h + (/^\d/.test(h) ? '.' : '')) || !h.includes('.')
const RISKY = /\.(exe|bat|cmd|ps1|psm1|vbs|vbe|js|mjs|cjs|jse|wsf|hta|msi|scr|com|pif|lnk|url|reg|dll|jar|py|sh)$/i

/** O arquivo é um documento de trabalho da empresa? Instruções, permissões e configurações não são. */
export function ownDocument(root: string, path: unknown): boolean {
  if (typeof path !== 'string' || !path) return false
  try {
    const base = realpathSync(root), full = isAbsolute(path) ? path : resolve(base, path)
    let up = dirname(full); while (!existsSync(up) && dirname(up) !== up) up = dirname(up)
    // Um atalho no meio do caminho não pode levar a gravação para fora da pasta.
    const real = existsSync(full) ? realpathSync(full) : join(realpathSync(up), relative(up, full)), rel = relative(base, real), parts = rel.split(sep)
    if (!rel || rel.startsWith('..') || isAbsolute(rel) || /[:]/.test(rel)) return false
    if (parts[0] === '.claude' && /^agent-memory(-local)?$/.test(parts[1] ?? '') && parts.length > 3) return /\.md$/i.test(rel)
    return !parts.some(p => p.startsWith('.')) && !/^(claude|agents)(\.local)?\.md$/i.test(basename(rel)) && !RISKY.test(rel)
  } catch { return false }
}

/** Consultar uma skill da empresa é só ler instruções, desde que ela não traga permissões ou comandos próprios. */
function plainSkill(root: string, name: unknown): boolean {
  if (typeof name !== 'string' || !/^[\p{L}\p{N}_-]+$/u.test(name)) return false
  try { const fm = parseFrontmatter(readFileSync(join(root, '.claude', 'skills', name, 'SKILL.md'), 'utf8')); return !!fm && fm.data.name === name && !Object.keys(fm.data).some(k => /^(allowed[-_]tools|hooks|shell)$/i.test(k)) } catch { return false }
}

/**
 * Decide o que passa sem perguntar. Na dúvida, pergunta.
 * "auto" libera o trabalho dentro da pasta da empresa e a leitura da web e das conexões;
 * comandos, envios e qualquer mudança fora da pasta continuam pedindo aprovação.
 */
export function judge(tool: string, input: Record<string, unknown>, o: { root: string; autonomy: Autonomy; rules: string[]; readOnly: (tool: string) => boolean; safeClick: (ref: unknown) => boolean; /** Página aberta no navegador. */ page?: string }): Verdict {
  const auto = o.autonomy === 'auto', remember = (key: string, label: string): Verdict => (o.rules.includes(key) ? { action: 'allow' } : { action: 'ask', rule: { key, label } }), allow: Verdict = { action: 'allow' }, ask: Verdict = { action: 'ask' }
  if (tool.startsWith('mcp__atlas__')) return tool === 'mcp__atlas__criar_rotina' || tool === 'mcp__atlas__remover_rotina' ? ask : allow
  if (tool === 'Skill') return plainSkill(o.root, input.skill) ? allow : ask
  if (tool === 'WebSearch') return auto ? allow : remember('busca', 'pesquisas na web')
  if (tool === 'WebFetch' || tool === 'mcp__navegador__abrir') {
    const h = host(input.url)
    // Um endereço longo demais pode estar levando dados da pessoa para fora.
    if (!h || isPrivateHost(h) || carries(String(input.url)) > 300) return ask
    return auto ? allow : remember(`site:${h}`, `abrir ${h}`)
  }
  if (/^mcp__navegador__(ler|voltar|rolar)$/.test(tool)) return allow
  if (tool === 'mcp__navegador__preencher') { const h = host(o.page); return h ? remember(`preencher:${h}`, `preencher campos em ${h}`) : ask }
  if (tool === 'mcp__navegador__clicar') return auto && o.safeClick(input.elemento) ? allow : ask
  if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(tool)) return auto && ownDocument(o.root, input.file_path ?? input.notebook_path) ? allow : ask
  if (tool.startsWith('mcp__')) return !o.readOnly(tool) ? ask : auto ? allow : remember(`ler:${tool}`, 'esta consulta')
  return ask
}
