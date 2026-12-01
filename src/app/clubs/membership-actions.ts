'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

export async function assignMember(formData: FormData) {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) redirect('/login')
  const { data: memberships, error } = await supabase.from('members').select('role').eq('user_id', user.id)
  if (error || !memberships?.some(m => m.role === 'admin')) redirect('/clubs?membership=denied')
  const email = String(formData.get('email') ?? '').trim()
  const club = String(formData.get('club_id') ?? '')
  const role = String(formData.get('role') ?? '')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(club) || !['treasurer','auditor','viewer'].includes(role)) redirect('/clubs?membership=invalid')
  const { error: assignmentError } = await supabase.rpc('assign_treasury_member', { p_email: email, p_club_id: club, p_role: role })
  if (assignmentError) redirect(assignmentError.code === '23505' ? '/clubs?membership=duplicate' : '/clubs?membership=failed')
  revalidatePath('/clubs')
  redirect('/clubs?membership=success')
}
