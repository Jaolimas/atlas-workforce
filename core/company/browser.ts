import type { BrowserState } from '../../shared/types'
import { isPrivateHost } from './policy'

export interface PageElement { ref: number; kind: 'link' | 'botao' | 'campo' | 'escolha'; label: string; href: string | null }
/** Navegador embutido, um por empresa. Implementado no processo principal com uma aba isolada do Chromium. */
export interface BrowserPort {
  open(session: string, url: string): Promise<string>
  read(session: string): Promise<string>
  click(session: string, ref: number): Promise<string>
  fill(session: string, ref: number, text: string): Promise<string>
  back(session: string): Promise<string>
  scroll(session: string, down: boolean): Promise<string>
  /** Último elemento mostrado ao agente com esse número. */
  element(session: string, ref: unknown): PageElement | null
  state(session: string): BrowserState
  agent(session: string, name: string | null): void
}
const COMMITS = /envi|candidat|inscre|compr|pag(ar|ue|amento)|confirm|public|post(ar)?\b|exclu|apag|remov|delet|assin|contrat|aceit|concord|salv|sair|logout|sign ?out|submit|send|apply|buy|pay|order|checkout|publish|remove|subscribe|agree|accept|save|unsubscribe/i
/** Só um link comum pode ser aberto sem perguntar. Botões podem enviar algo, então sempre perguntam. */
export const isPlainLink = (e: PageElement | null) => {
  if (!e || e.kind !== 'link' || !e.href || COMMITS.test(e.label)) return false
  try { const u = new URL(e.href); return /^https?:$/.test(u.protocol) && !isPrivateHost(u.hostname) && !COMMITS.test(u.pathname + u.search) } catch { return false }
}
/** Texto digitado na barra de endereço: vira um endereço ou uma pesquisa. */
export function toUrl(text: string): string {
  const t = text.trim()
  if (/^https?:\/\//i.test(t)) return t
  return /^[^\s/]+\.[a-z]{2,}(?:[/:?#].*)?$/i.test(t) ? `https://${t}` : `https://www.google.com/search?q=${encodeURIComponent(t)}`
}
