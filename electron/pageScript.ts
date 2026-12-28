/**
 * Código que lê e usa a página, executado num mundo isolado: o site não consegue vê-lo nem alterá-lo.
 * É texto porque roda dentro da aba, sem acesso a nada do ATLAS.
 */
export const PAGE = `(() => {
  const S = globalThis.__atlas ??= { els: new Map() };
  const cut = (s, n) => { s = (s || '').replace(/\\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s };
  const secret = e => e.matches('input[type=password],input[type=file],input[type=hidden]') || /\\b(cc-|one-time-code|current-password|new-password)/.test(e.autocomplete || '') || /(card.?number|cvv|cvc|security.?code|senha|password|passwd|\\botp\\b)/i.test([e.name, e.id, e.placeholder, e.getAttribute('aria-label')].join(' '));
  const name = e => cut(e.getAttribute('aria-label') || (e.labels && [...e.labels].map(l => l.innerText).join(' ')) || e.innerText || e.placeholder || e.title || (e.tagName === 'INPUT' && /^(submit|button|reset)$/.test(e.type) ? e.value : '') || e.querySelector?.('img[alt]')?.alt || e.name || '', 140);
  const kind = e => e.tagName === 'A' && e.href ? 'link' : e.tagName === 'SELECT' ? 'escolha' : e.tagName === 'TEXTAREA' || e.isContentEditable || (e.tagName === 'INPUT' && !/^(submit|button|reset|image|checkbox|radio|file|hidden)$/.test(e.type)) ? 'campo' : 'botao';
  const describe = e => ({ kind: kind(e), label: name(e), href: e.tagName === 'A' ? e.href : null });
  const USE = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[role=option],[contenteditable=""],[contenteditable=true]';
  const read = () => {
    S.els = new Map(); const list = [], out = []; let size = 0, seen = 0;
    const put = s => { if (size < 24000) { out.push(s); size += s.length } };
    const walk = n => {
      if (size >= 24000 || ++seen > 25000) return;
      if (n.nodeType === 3) { const t = n.data.replace(/\\s+/g, ' '); if (t.trim()) put(t); return }
      if (n.nodeType !== 1 || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|SVG|IFRAME|HEAD)$/i.test(n.tagName)) return;
      const c = getComputedStyle(n);
      if (c.display === 'none' || c.visibility === 'hidden' || c.opacity === '0' || parseFloat(c.fontSize) < 2) return;
      if (n.matches(USE) && list.length < 400) {
        const r = n.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          const d = { ref: list.length + 1, ...describe(n) }; list.push(d); S.els.set(d.ref, n);
          const v = d.kind === 'campo' || d.kind === 'escolha' ? (secret(n) ? ' (só a pessoa preenche)' : ' = "' + cut(n.tagName === 'SELECT' ? n.selectedOptions[0]?.text : n.value ?? n.innerText, 120) + '"') : /^(checkbox|radio)$/.test(n.type) ? (n.checked ? ' (marcado)' : ' (desmarcado)') : '';
          const opts = n.tagName === 'SELECT' ? ' opções: ' + [...n.options].slice(0, 30).map(o => cut(o.text, 40)).join(' | ') : '';
          put(' [' + d.ref + ' ' + d.kind + ': ' + d.label + v + opts + (n.disabled ? ' (desativado)' : '') + '] '); return;
        }
      }
      const block = /^(block|flex|grid|list-item|table|table-row)$/.test(c.display);
      if (block) put('\\n'); if (/^H[1-4]$/.test(n.tagName)) put('## ');
      for (const k of (n.shadowRoot || n).childNodes) walk(k);
      if (block) put('\\n');
    };
    if (document.body) walk(document.body);
    return { url: location.href, title: document.title, text: out.join('').replace(/[ \\t]*\\n\\s*/g, '\\n').trim(), list, more: size >= 24000 };
  };
  // O elemento precisa ser o mesmo que o agente leu e a pessoa aprovou.
  const same = (ref, was) => { const e = S.els.get(ref); if (!e || !e.isConnected) return null; const d = describe(e); return d.kind === was.kind && d.label === was.label && d.href === was.href ? e : null };
  const click = (ref, was) => { const e = same(ref, was); if (!e) return 'mudou'; e.scrollIntoView({ block: 'center' }); if (e.disabled) return 'desativado'; e.focus?.(); e.click(); return 'ok' };
  const fill = (ref, was, text) => {
    const e = same(ref, was); if (!e) return 'mudou'; if (secret(e)) return 'segredo'; if (e.disabled || e.readOnly) return 'desativado';
    e.scrollIntoView({ block: 'center' }); e.focus?.();
    if (e.tagName === 'SELECT') { const o = [...e.options].find(o => o.text.trim().toLowerCase() === text.trim().toLowerCase()) || [...e.options].find(o => o.value === text); if (!o) return 'opcao'; e.value = o.value }
    else if (e.isContentEditable) e.textContent = text;
    else if (kind(e) === 'campo') Object.getOwnPropertyDescriptor(e.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(e, text);
    else return 'campo';
    e.dispatchEvent(new InputEvent('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return 'ok';
  };
  return { read, click, fill, scroll: d => { scrollBy(0, (d ? 1 : -1) * Math.max(300, innerHeight * .85)); return 'ok' } };
})()`
