import { LIMITS, type DepartmentDraft } from '../../shared/types'
export type Dept = DepartmentDraft
const size = (d: Dept) => d.agentKeys.length + (d.managerKey ? 1 : 0)
/** Ajusta a quantidade de departamentos sem perder nem duplicar agentes e sem passar do limite por andar. */
export function regroup(depts: Dept[], n: number): Dept[] {
  let out = depts.map(d => ({ ...d, agentKeys: [...d.agentKeys] }))
  while (out.length < n) {
    const i = out.reduce((b, d, k) => (size(d) > size(out[b]) ? k : b), 0), big = out[i]
    if (size(big) < 2) break
    const cut = Math.max(1, Math.floor(big.agentKeys.length / 2)), moved = big.agentKeys.splice(big.agentKeys.length - cut)
    let k = out.length + 1; while (out.some(d => d.name === `Departamento ${k}`)) k++
    out.push({ name: `Departamento ${k}`, basis: 'definido por você na criação', managerKey: null, managerBasis: null, agentKeys: moved })
  }
  while (out.length > n) {
    // Desfaz o menor departamento e distribui a equipe onde houver vaga; o antigo gerente vira membro.
    const i = out.reduce((b, d, k) => (size(d) <= size(out[b]) ? k : b), 0), gone = out[i], rest = out.filter((_, k) => k !== i), team = [...(gone.managerKey ? [gone.managerKey] : []), ...gone.agentKeys]
    if (rest.reduce((v, d) => v + LIMITS.agentsPerDepartment - d.agentKeys.length, 0) < team.length) break
    for (const key of team) rest.reduce((b, d) => (d.agentKeys.length < b.agentKeys.length ? d : b)).agentKeys.push(key)
    out = rest
  }
  return out
}
