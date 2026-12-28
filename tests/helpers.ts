import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { openDatabase } from '../core/db'
import { Repository } from '../core/repository'
import { AtlasService, type ProposalEdit } from '../core/service'
import type { CompanyProposal, OfficeStyle } from '../shared/types'

export const tmp = () => mkdtempSync(join(tmpdir(), 'atlas-test-'))
export function files(root: string, f: Record<string, string>) { for (const [k, v] of Object.entries(f)) { mkdirSync(dirname(join(root, k)), { recursive: true }); writeFileSync(join(root, k), v) } return root }
export const agentMd = (name: string, extra = '') => `---\nname: ${name}\ndescription: Faz ${name}\n${extra}---\n\nInstruções.\n\n- Cuidar de ${name} com atenção\n`
export function makeService(dir = tmp()) { const { db } = openDatabase(dir); return { dir, db, svc: new AtlasService(new Repository(db), { dir }) } }
export const editOf = (p: CompanyProposal, style: OfficeStyle = 'startup', name = p.name): ProposalEdit => ({ name, description: p.description, style, departments: p.departments.map(({ name, managerKey, agentKeys }) => ({ name, managerKey, agentKeys })) })
export function demo(svc: AtlasService, name = 'Demo', style: OfficeStyle = 'startup') { const id = svc.createDraft(); return svc.commit(id, editOf(svc.proposeDemo(id), style, name), null) }
export async function until(f: () => unknown, ms = 4000) { for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 15))) if (f()) return; throw new Error('Tempo esgotado: ' + f) }
