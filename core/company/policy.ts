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
export function ownDocument(root: string, path: unknown, programs = false): boolean {
  if (typeof path !== 'string' || !path) return false
  try {
    const base = realpathSync(root), full = isAbsolute(path) ? path : resolve(base, path)
    let up = dirname(full); while (!existsSync(up) && dirname(up) !== up) up = dirname(up)
    // Um atalho no meio do caminho não pode levar a gravação para fora da pasta.
    const real = existsSync(full) ? realpathSync(full) : join(realpathSync(up), relative(up, full)), rel = relative(base, real), parts = rel.split(sep)
    if (!rel || rel.startsWith('..') || isAbsolute(rel) || /[:]/.test(rel)) return false
    if (parts[0] === '.claude' && /^agent-memory(-local)?$/.test(parts[1] ?? '') && parts.length > 3) return /\.md$/i.test(rel)
    return !parts.some(p => p.startsWith('.')) && !/^(claude|agents)(\.local)?\.md$/i.test(basename(rel)) && (programs || !RISKY.test(rel))
  } catch { return false }
}

const MONEY = /compr(ar|e|a)\b|pag(ar|ue|amento)|assin(ar|e|atura)\b|contrat|transfer|\bpix\b|checkout|purchas|\b(buy|pay|order|subscribe|refund)\b/i, ERASE = /exclu|apag|delet|remov|encerrar conta|erase|trash/i
const FINAL_TOOL = /(^|[_-])(pay|payments?|purchase|buy|checkout|charge|refund|transfer|subscribe|delete|remove|trash|drop|destroy|erase)([_-]|$)/i
/** Anúncios gastam dinheiro: nestes serviços, tudo o que não é consulta pergunta. */
const ADS = /^mcp__(metaads|tiktokads)__/, ADS_SLUG = /ADS_(?!(GET|LIST|READ|SEARCH|BROWSE|FETCH)_)/
/** Gerar mídia gasta créditos ou saldo: pergunta, e a pessoa pode liberar de vez. O que publica, compra ou aluga pergunta sempre. */
const STUDIO = /^mcp__(open)?higgsfield__/, STUDIO_ALWAYS = /ads_|gpu|rent|trial|limit|publi|deploy|shar|connect|purchas|contest|secret|member/i
/** O Composio recebe a ação dentro do pedido, então o nome da ferramenta não diz o que ela faz. */
const inner = (tool: string, input: unknown) => (tool.startsWith('mcp__composio__') ? (JSON.stringify(input) ?? '').match(/\b[A-Z][A-Z0-9]+(_[A-Z0-9]+)+\b/g) ?? [] : [])
/** Senhas, chaves e dados do navegador. */
const SECRET = /\.(ssh|aws|gnupg|kube|docker|netrc|git-credentials|npmrc|env)\b|id_(rsa|ed25519)|credential|login data|cookies|cmdkey|vaultcmd|printenv|env:\*?(\s|$)|appdata(?![\\/]+local[\\/]+temp)/i
/** Instruções e permissões do próprio agente. */
const OWN = /\.claude(?![\\/]+(skills|agent-memory)\b)|claude(\.local)?\.md/i
const SYSTEM = /\b(diskpart|shutdown|bcdedit|vssadmin|schtasks|netsh|takeown|icacls|runas|format(\.com)?\s+[a-z]:|format-volume|(stop|restart)-computer|set-executionpolicy|new-service|register-scheduledtask|reg(\.exe)?\s+(add|delete|import)|sc(\.exe)?\s+(create|delete|config)|net\s+(user|localgroup)|invoke-expression|iex)\b|-verb\s+runas|-e(nc|ncodedcommand)\s|\|\s*(sudo\s+)?(sh|bash|zsh|python3?|node|powershell|pwsh)\b|hk(lm|cu|ey_)|push\s.*(--force|-f\b)|reset\s+--hard|clean\s+-\w*f/i
const REMOVE = /(^|[\s;&|({])(rm|rmdir|rd|del|erase|ri|remove-item|unlink|shred|clear-content)(\.exe)?\s([^;&|\n]*)/gi
/** Ler as próprias instruções é livre. Qualquer outro uso delas num comando pode alterá-las. */
const alters = (command: string) => command.replace(/\d?>\s*(&\d|\/dev\/null|\$null)/g, '').split(/[;\n|]|&&/).some(c => OWN.test(c) && (/>|-exec/.test(c) || !/^[\s({]*(do\s+|then\s+)?(cat|type|ls|dir|head|tail|grep|rg|find|wc|stat|test|echo|get-content|get-childitem|gc|gci|select-string)\s/i.test(c)))
/** O comando apaga em massa ou fora da pasta, mexe no computador ou toca em segredos? Reconhece o que está escrito; não analisa programas. */
export function gravely(command: unknown): boolean {
  if (typeof command !== 'string' || !command.trim() || SECRET.test(command) || alters(command) || SYSTEM.test(command)) return true
  return [...command.matchAll(REMOVE)].some(m => /(^|\s)(-\w*r\w*|--recursive|\/s)\b|[*?~$%]|\.\.|(^|[\s"'])([a-z]:|[\\/])/i.test(m[4])) || /\s-delete\b/i.test(command)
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
 * "full" libera também comandos, conexões e sites, e só pergunta no que envolve dinheiro, exclusão, segredos,
 * o próprio computador ou as permissões do agente. As avaliações de roteiro, áudio e versão final são outro caminho.
 */
export function judge(tool: string, input: Record<string, unknown>, o: { root: string; autonomy: Autonomy; rules: string[]; readOnly: (tool: string) => boolean; safeClick: (ref: unknown) => boolean; /** Página aberta no navegador. */ page?: string; /** Texto do botão ou link que será clicado. */ label?: string }): Verdict {
  const full = o.autonomy === 'full', auto = full || o.autonomy === 'auto', remember = (key: string, label: string): Verdict => (o.rules.includes(key) ? { action: 'allow' } : { action: 'ask', rule: { key, label } }), allow: Verdict = { action: 'allow' }, ask: Verdict = { action: 'ask' }
  if (tool.startsWith('mcp__atlas__')) return tool === 'mcp__atlas__criar_rotina' || tool === 'mcp__atlas__remover_rotina' ? (full ? allow : ask) : allow
  if (tool === 'Skill') return plainSkill(o.root, input.skill) ? allow : ask
  if (tool === 'WebSearch') return auto ? allow : remember('busca', 'pesquisas na web')
  if (tool === 'WebFetch' || tool === 'mcp__navegador__abrir') {
    const h = host(input.url)
    // Um endereço longo demais pode estar levando dados da pessoa para fora.
    if (!h || isPrivateHost(h) || (!full && carries(String(input.url)) > 300)) return ask
    return auto ? allow : remember(`site:${h}`, `abrir ${h}`)
  }
  if (/^mcp__navegador__(ler|voltar|rolar)$/.test(tool)) return allow
  if (tool === 'mcp__navegador__preencher') { const h = host(o.page); return h && full && !isPrivateHost(h) ? allow : h ? remember(`preencher:${h}`, `preencher campos em ${h}`) : ask }
  if (tool === 'mcp__navegador__clicar' && full) return o.label !== undefined && !isPrivateHost(host(o.page) ?? '') && !MONEY.test(o.label) && !ERASE.test(o.label) ? allow : ask
  if (tool === 'mcp__navegador__clicar') return auto && o.safeClick(input.elemento) ? allow : ask
  if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(tool)) return auto && ownDocument(o.root, input.file_path ?? input.notebook_path, full) ? allow : ask
  if (STUDIO.test(tool) && !o.readOnly(tool)) return STUDIO_ALWAYS.test(tool) || FINAL_TOOL.test(tool) ? ask : tool.startsWith('mcp__open') ? remember('gerar:openhiggsfield', 'gerações pagas com a chave do Higgsfield') : remember('gerar:higgsfield', 'o uso dos créditos do Higgsfield')
  if (tool.startsWith('mcp__') && full && !o.readOnly(tool)) return ADS.test(tool) || inner(tool, input).some(s => FINAL_TOOL.test(s) || ADS_SLUG.test(s)) || FINAL_TOOL.test((tool.split('__').at(-1) ?? '').replace(/([a-z])([A-Z])/g, '$1_$2')) || /\b(drop|truncate|delete\s+from)\b/i.test(String(input.sql ?? input.query ?? '')) ? ask : allow
  if (tool.startsWith('mcp__')) return !o.readOnly(tool) ? ask : auto ? allow : remember(`ler:${tool}`, 'esta consulta')
  if (full && (tool === 'Bash' || tool === 'PowerShell')) return gravely(input.command) ? ask : allow
  if (full && ['Read', 'Glob', 'Grep', 'LS'].includes(tool)) return SECRET.test(`${input.file_path ?? ''} ${input.path ?? ''} ${input.pattern ?? ''}`) ? ask : allow
  if (full && ['Agent', 'Task', 'TodoWrite', 'ToolSearch'].includes(tool)) return allow
  return ask
}
