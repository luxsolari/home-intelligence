import { beforeEach, expect, it, vi } from "vitest"

const m = vi.hoisted(() => ({ profile: vi.fn(), request: vi.fn(), mode: vi.fn(), writes: [] as string[], behavior: 'throw' }))
vi.mock('@/features/people/profiles', () => ({ getCurrentProfile: m.profile, getProfileById: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from: () => ({
  select: () => ({ eq: () => ({ single: async () => ({ data: { created_by: 'u' } }) }) }),
  delete: () => ({ eq: (_: string, id: string) => ({ select: async () => { m.writes.push(id); if (m.behavior === 'throw') throw Error('lost response'); return {data:null,error:{message:'connection lost'}} } }) }),
}) }) }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/features/requests/actions', () => ({ requestDeletion: m.request, requestEdit: vi.fn() }))
vi.mock('@/features/settings/actions', () => ({ getMemberPermissions: async () => ({data: []}) }))
vi.mock('@/lib/permission-utils', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/permission-utils')>()), resolveEditMode: m.mode }))
import { deleteMultipleTransactions } from './actions'
beforeEach(() => { m.writes.length=0; m.profile.mockResolvedValue({role:'admin',id:'u'}); m.behavior='throw'; m.request.mockReset(); m.mode.mockReturnValue('request') })
it('stops after a deletion commits but its response is lost', async () => {
 const result=await deleteMultipleTransactions(['a','b'])
 expect(m.writes).toEqual(['a'])
 expect(result.outcomes).toEqual([{id:'a',status:'unknown'},{id:'b',status:'unattempted'}])
})
it('treats an ambiguous returned database error as unknown and stops', async () => {
 m.behavior='error'; const result=await deleteMultipleTransactions(['a','b'])
 expect(result.outcomes).toEqual([{id:'a',status:'unknown'},{id:'b',status:'unattempted'}])
 expect(m.writes).toEqual(['a'])
})
it('stops after an approval request commits but its response is lost', async () => {
 m.profile.mockResolvedValue({role:'member',id:'u'}); m.request.mockResolvedValue({success:false,error:'Error al crear la solicitud'})
 const result=await deleteMultipleTransactions(['a','b'])
 expect(m.request).toHaveBeenCalledTimes(1)
 expect(result.outcomes).toEqual([{id:'a',status:'unknown'},{id:'b',status:'unattempted'}])
})
