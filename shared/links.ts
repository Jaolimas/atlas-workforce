/** Endereço completo de um link digitado pela pessoa, ou null se não for um link da web. */
export function asLink(text: string): string | null {
  const s = text.trim(); if (!s || /\s/.test(s) || s.length > 2000) return null
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(s) && !/^[^/:]+\.[^/:]+:\d/.test(s) ? s : `https://${s}`)
    return /^https?:$/.test(u.protocol) && !u.username && !u.password && /[^.]\.[^.]/.test(u.hostname) ? u.href.replaceAll('|', '%7C') : null
  } catch { return null }
}
/** Separa um texto com um ou mais links. `bad` é o primeiro trecho que não é link. */
export function splitLinks(text: string): { links: string[]; bad: string | null } {
  const links: string[] = []; let bad: string | null = null
  for (const p of text.split(/[\s]+/).map(x => x.replace(/[,;]+$/, '')).filter(Boolean)) { const l = asLink(p); if (l) { if (!links.includes(l)) links.push(l) } else bad ??= p }
  return { links, bad }
}
