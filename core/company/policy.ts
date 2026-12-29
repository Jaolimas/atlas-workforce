import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { Autonomy, Spending } from '../../shared/types'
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
/** Anúncios gastam dinheiro e o GitHub publica em nome da pessoa: nestes serviços, tudo o que não é consulta pergunta. */
const ALWAYS = /^mcp__(metaads|tiktokads|github)__/, ALWAYS_SLUG = /((^|_|meta|google|tiktok|facebook|linkedin)ads|^github)_(?!(get|list|read|search|browse|fetch)_)/i
/** Gerar mídia gasta créditos ou saldo. Pela chave há preço em dólar e a pessoa pode liberar até um teto; a conexão oficial não informa preço, então pergunta sempre. */
const STUDIO = /^mcp__(open)?higgsfield__/
/** O Composio recebe a ação dentro do pedido, então o nome da ferramenta não diz o que ela faz. O terminal remoto dele roda qualquer coisa. */
const REMOTE = /^mcp__composio__.*(remote|workbench|bash|shell|sandbox)/i
const inner = (tool: string, input: unknown) => (tool.startsWith('mcp__composio__') ? (JSON.stringify(input) ?? '').match(/\b[a-z][a-z0-9]+(_[a-z0-9]+)+\b/gi) ?? [] : [])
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

const CMD = '(^|[\\s;&|({"\'\\\\/])', NET = /\b(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b/i
/** Formas comuns de mandar dados para fora. Baixar um arquivo de um endereço simples não é uma delas. */
const SENDS = [
  /\bcurl(\.exe)?\b[^|;\n]*\s(-[a-z]*[TdFK]|--(data|form|upload|json|config|url-query)|(-[a-zA-Z]*X|--request)[\s=]*["']?(?!get\b|["'\s]))/,
  /\b(iwr|irm|invoke-webrequest|invoke-restmethod)\b[^|;\n]*\s-(me\w*[\s:]+["']?(?!get\b|["'\s])|b\w*|inf\w*|form)/i, /\bwget\b[^|;\n]*--(post|body|method)/i,
  new RegExp(`${CMD}(scp|sftp|t?ftp|rsync|ssh|telnet|nc|ncat|netcat|socat|bitsadmin|start-bitstransfer|send-mailmessage|rclone|certutil|nslookup|dig|resolve-dnsname|gh|aws|gcloud|gsutil|az|vercel|netlify|firebase|wrangler)(\\.exe)?["']?(\\s|$)`, 'i'),
  /\bgit\b[^|;\n]*\s(push|remote\s+(add|set-url)|send-email)\b/i, /\b(npm|pnpm|yarn|twine|cargo)\s+(publish|upload)\b/i, /\/dev\/(tcp|udp)\/|(tcp|web|http|smtp|udp)client|xmlhttp/i,
  /\bffmpeg\b[^|;\n]*\b(https?|rtmps?|rtsps?|ftp|sftp|tcp|udp|srt|tls):\/\//i,
]
/** O ambiente pode ter chaves de outros programas. */
const ENVIRONMENT = /(^|[;&|(\n]\s*)(env|set|export(\s+-p)?|declare\s+-x|get-variable)\s*($|[;&|>\n)])/i
/** Programas e scripts fazem o que quiserem por dentro: a pessoa decide uma vez por empresa. */
const PROGRAM = [
  new RegExp(`${CMD}(python[\\d.]*|pyw?|node|deno|bun|perl|ruby|php|lua|osascript|cscript|wscript|mshta|rundll32|regsvr32|npx|npm|pnpm|yarn|uvx?|pipx?|bash|sh|zsh|cmd|powershell|pwsh|dotnet|java|go|cargo|make|docker|wsl)(\\.exe)?["']?\\s+(?!(-v|-V|--version)\\s*$)\\S`, 'i'),
  /\.(ps1|sh|bat|cmd|vbs|wsf|jar)\b|(^|[\s;&|"'])\.[\\/]\S+\.exe\b|\b(eval|exec|add-type|start-process|start|invoke-command|invoke-item)\s|\[[\w.]+\]::/i,
  /\b(xargs|awk|gawk)\s|\s-(exec|ok)(dir)?\s|\bgit\b[^|;\n]*\s(-c\s|config\s|submodule\s|clone\s)/i,
]
/** Código escrito no próprio comando não tem arquivo para conferir: pergunta cada vez. */
function inline(command: string): boolean {
  for (const m of command.matchAll(/(?:^|[\s;&|({"'\\/])(?:python[\d.]*|pyw?|node|deno|bun|npx|perl|ruby|php|lua|osascript|bash|sh|zsh|cmd|powershell|pwsh|wsl)(?:\.exe)?["']?[ \t]+([^;&|\n]*)/gi)) {
    if (m[1].includes('<<') || /^(eval|repl)\b/i.test(m[1])) return true
    const t = m[1].trim().split(/\s+/)
    for (let i = 0; /^[-/]/.test(t[i] ?? ''); i++) {
      if (/^(-[a-z]*[cerpE]|--?(eval|print|command|run)(=.*)?|\/[ckr]|-)$/i.test(t[i])) return true
      if (/^-/.test(t[i + 2] ?? '') && !/^[-/]/.test(t[i + 1])) i++ // valor da opção
    }
  }
  return false
}
const plain = (p: string) => p.replaceAll('\\', '/').replace(/\/+$/, '')
const real = (p: string) => { try { return realpathSync(p) } catch { return p } }
/** O caminho fica dentro de uma das pastas liberadas, mesmo passando por um atalho? */
export function within(roots: string[], path: string): boolean {
  try {
    const full = resolve(real(roots[0]), path); let up = full; while (!existsSync(up) && dirname(up) !== up) up = dirname(up)
    const at = join(realpathSync(up), relative(up, full))
    return roots.some(r => { const rel = relative(real(r), at); return !rel || (rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel)) })
  } catch { return false }
}
/** O comando cita um lugar fora das pastas da empresa? Programas instalados e a pasta temporária não contam. */
function strays(command: string, roots: string[]): boolean {
  let c = command.replace(/\bhttps?:\/\/[^\s"'<>|;)]+/gi, ' ').replaceAll('\\', '/')
  for (const r of new Set([...roots, tmpdir()].flatMap(p => [plain(p), plain(real(p))]))) for (const f of [r, r.replace(/^([a-z]):/i, (_, d: string) => `/${d}`)]) c = c.replace(new RegExp(f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=[/\\s"\'`;,)]|$)', 'gi'), '.')
  return /(?<![\w])[a-z]:\/(?!(program|windows)\b)/i.test(c) || /(^|[\s"'=(`])(\/\/\w|~|\/[a-z]\/(?!(program|windows)\b)|\/(home|users|etc|mnt|root|var|proc|opt)\b|\/(?=[\s"'*]|$))/i.test(c)
    || /(^|[\s"'=(\/])\.\.(?=[\/\s"';)]|$)/.test(c) || /\$\{?(home|userprofile|homepath|oldpwd)\b|\$\{?env:(?!(te?mp|path)\b)|%(userprofile|home\w*|onedrive|public|systemdrive|localappdata)%/i.test(c) || /(^|[;&|\n]\s*)cd\s*($|[;&|\n])/.test(c)
}
/** Manda dados para fora, ou monta um endereço com algo lido do computador? */
export const sends = (c: string) => SENDS.some(r => r.test(c)) || (NET.test(c) && (/[`$]|%\w+%/.test(c) || (c.match(/https?:\/\/[^\s"'<>|;)]+/gi) ?? []).some(u => carries(u) > 300)))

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
 * envio de dados por comando, arquivos fora da empresa, o próprio computador ou as permissões do agente.
 * Programas e scripts perguntam até a pessoa liberar; código dentro do comando pergunta sempre. As avaliações de roteiro, áudio e versão final são outro caminho.
 */
export function judge(tool: string, input: Record<string, unknown>, o: { root: string; autonomy: Autonomy; rules: string[]; readOnly: (tool: string) => boolean; safeClick: (ref: unknown) => boolean; /** Página aberta no navegador. */ page?: string; /** Texto do botão ou link que será clicado. */ label?: string; /** Outras pastas que a pessoa ligou à empresa. */ folders?: string[]; /** Limites de gasto da empresa. */ spend?: Spending }): Verdict {
  const full = o.autonomy === 'full', auto = full || o.autonomy === 'auto', remember = (key: string, label: string): Verdict => (o.rules.includes(key) ? { action: 'allow' } : { action: 'ask', rule: { key, label } }), allow: Verdict = { action: 'allow' }, ask: Verdict = { action: 'ask' }
  // Só tocar num caminho de rede já entrega o login do Windows ao outro computador.
  if ([input.file_path, input.notebook_path, input.path, input.pattern].some(p => typeof p === 'string' && /^\s*[\\/]{2}/.test(p)) && !tool.startsWith('mcp__') && tool !== 'Grep') return ask
  if (tool === 'Grep' && /^\s*[\\/]{2}/.test(String(input.path ?? ''))) return ask
  if (tool.startsWith('mcp__atlas__')) return tool === 'mcp__atlas__criar_rotina' || tool === 'mcp__atlas__remover_rotina' ? (full ? allow : ask) : allow
  if (tool === 'Skill') return plainSkill(o.root, input.skill) ? allow : ask
  if (tool === 'WebSearch') return auto ? allow : remember('busca', 'pesquisas na web')
  if (tool === 'WebFetch' || tool === 'mcp__navegador__abrir') {
    const h = host(input.url)
    // Um endereço longo demais pode estar levando dados da pessoa para fora.
    if (!h || isPrivateHost(h) || carries(String(input.url)) > 300) return ask
    return auto ? allow : remember(`site:${h}`, `abrir ${h}`)
  }
  if (/^mcp__navegador__(ler|voltar|rolar)$/.test(tool)) return allow
  if (tool === 'mcp__navegador__preencher') { const h = host(o.page); return h && full && !isPrivateHost(h) ? allow : h ? remember(`preencher:${h}`, `preencher campos em ${h}`) : ask }
  if (tool === 'mcp__navegador__clicar' && full) return o.label !== undefined && !isPrivateHost(host(o.page) ?? '') && !MONEY.test(o.label) && !ERASE.test(o.label) ? allow : ask
  if (tool === 'mcp__navegador__clicar') return auto && o.safeClick(input.elemento) ? allow : ask
  if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(tool)) return auto && ownDocument(o.root, input.file_path ?? input.notebook_path, full) ? allow : ask
  if (tool === 'mcp__openhiggsfield__gerar') {
    const key = 'gerar:openhiggsfield', s = o.spend, cost = Number(input.custo_maximo_usd); if (!s) return ask
    // Liberado, ainda vale o teto que a pessoa definiu. Acima dele, pergunta cada vez.
    return o.rules.includes(key) ? (cost > 0 && cost <= s.each && s.today + cost <= s.day + 1e-9 ? allow : ask) : { action: 'ask', rule: { key, label: `gerações pagas de até US$ ${s.each} cada e US$ ${s.day} por dia` } }
  }
  if (tool === 'mcp__openhiggsfield__enviar_arquivo') return remember('enviar:openhiggsfield', 'enviar arquivos de referência ao Higgsfield')
  if (REMOTE.test(tool)) return ask
  if (STUDIO.test(tool) && !o.readOnly(tool)) return ask
  if (tool.startsWith('mcp__') && full && !o.readOnly(tool)) return ALWAYS.test(tool) || inner(tool, input).some(s => FINAL_TOOL.test(s) || ALWAYS_SLUG.test(s)) || FINAL_TOOL.test((tool.split('__').at(-1) ?? '').replace(/([a-z])([A-Z])/g, '$1_$2')) || /\b(drop|truncate|delete\s+from)\b/i.test(String(input.sql ?? input.query ?? '')) ? ask : allow
  if (tool.startsWith('mcp__')) return !o.readOnly(tool) ? ask : auto ? allow : remember(`ler:${tool}`, 'esta consulta')
  const roots = [o.root, ...(o.folders ?? [])]
  if (full && (tool === 'Bash' || tool === 'PowerShell')) {
    if (gravely(input.command)) return ask
    const c = String(input.command); if (ENVIRONMENT.test(c) || inline(c) || sends(c) || strays(c, roots)) return ask
    return PROGRAM.some(r => r.test(c)) ? remember('programas', 'executar programas e scripts nesta empresa') : allow
  }
  if (full && ['Read', 'Glob', 'Grep', 'LS'].includes(tool)) {
    if (SECRET.test(`${input.file_path ?? ''} ${input.path ?? ''} ${input.pattern ?? ''}`)) return ask
    const p = String(input.file_path ?? input.path ?? '.'), glob = tool === 'Glob' ? String(input.pattern ?? '') : '', at = resolve(o.root, p)
    if (isAbsolute(glob) || /(^|[\\/{,])\.\.([\\/]|$)/.test(glob)) return ask
    if (within([...roots, tmpdir()], at)) return allow
    const dir = tool === 'Read' ? dirname(at) : at; return remember(`ler-pasta:${dir}`, `ler arquivos em ${dir}`)
  }
  if (full && ['Agent', 'Task', 'TodoWrite', 'ToolSearch'].includes(tool)) return allow
  return ask
}
