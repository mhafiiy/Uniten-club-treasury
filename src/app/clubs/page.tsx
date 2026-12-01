import { CLUB_CATEGORIES } from '@/lib/club-categories'
import { registerClub } from './actions'
import { assignMember, changeMember } from './membership-actions'
import { redirect } from 'next/navigation'
import AppShell from '@/components/app-shell'
import { createClient } from '@/lib/supabase/server'

const money = (n: number) => new Intl.NumberFormat('en-MY', { style: 'currency', currency: 'MYR' }).format(n)

// Confirmed historical aliases; reporting only, never used to grant access.
function canonicalName(name: string | null) {
  if (name === 'Energy, Economics & Environmental Student Club') return '3ESC'
  if (name === 'Persatuan Silat Seni Gayong') return 'PSSGM UNITEN'
  return name
}

export default async function ClubsPage({ searchParams }: { searchParams: Promise<{ q?: string; registration?: string; membership?: string }> }) {
  const { q, registration, membership } = await searchParams
  const search = typeof q === 'string' ? q.trim().slice(0, 100) : ''
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) redirect('/login')

  const { data: memberships, error: membershipError } = await supabase.from('members').select('club_id, role').eq('user_id', user.id)
  const admin = !membershipError && (memberships ?? []).some(m => m.role === 'admin')
  const ids = (memberships ?? []).flatMap(m => m.club_id ? [m.club_id as string] : [])
  const { data: clubs, error: clubError } = admin
    ? await supabase.from('clubs').select('id, name, category').order('name')
    : !membershipError && ids.length
      ? await supabase.from('clubs').select('id, name, category').in('id', ids).order('name')
      : { data: [], error: null }
  const directory = admin ? await supabase.rpc('list_treasury_members') : { data: [], error: null }
  const memberRows = (directory.data ?? []) as { membership_id: string; club_id: string; email: string; role: string }[]
  const { data: transactions, error: transactionError, count } = await supabase.from('transactions')
    .select('club_name, amount, type', { count: 'exact' }).is('voided_at', null)
  const incomplete = !!transactionError || count === null || count !== (transactions ?? []).length
  const unmatched = admin && !incomplete && !clubError && !membershipError ? (transactions ?? []).filter(t => !(clubs ?? []).some(c => c.name === canonicalName(t.club_name))) : []
  const unmatchedNet = unmatched.reduce((sum, t) => sum + (t.type === 'INCOME' ? Number(t.amount) : t.type === 'EXPENSE' ? -Number(t.amount) : 0), 0)
  const visible = (clubs ?? []).filter(c => [c.name, c.category ?? ''].some(v => v.toLowerCase().includes(search.toLowerCase())))
  return (
    <AppShell email={user.email ?? ''}>
      <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
        <header><h1 className="text-2xl font-semibold">Clubs</h1><p className="mt-1 text-sm text-muted-foreground">Directory and financial overview for your authorised clubs.</p></header>
        {admin && !clubError && <details className="rounded-xl border bg-card p-4">
          <summary className="cursor-pointer font-medium">+ Register Club</summary>
          <form action={registerClub} className="mt-4 space-y-4">
            <label className="flex flex-col gap-1 text-sm">Official club name<input name="name" required maxLength={160} className="rounded-md border bg-background px-3 py-2" /></label>
            <label className="flex flex-col gap-1 text-sm">Club category<select name="category" required defaultValue="" className="rounded-md border bg-background px-3 py-2"><option value="" disabled>Select category</option>{CLUB_CATEGORIES.map(category => <option key={category} value={category}>{category}</option>)}</select></label>
            <p className="text-xs text-muted-foreground">Registration is recorded in the audit log.</p>
            <button className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">Register Club</button>
          </form>
        </details>}
        {registration && <p role="status" className="rounded-lg border p-3 text-sm">{registration === 'success' ? 'Club registered successfully.' : registration === 'duplicate' ? 'A club with this name already exists.' : registration === 'invalid' ? 'Enter a valid name and category.' : registration === 'denied' ? 'Administrator access required.' : 'Registration could not be completed.'}</p>}
        {admin && !clubError && <details className="rounded-xl border bg-card p-4">
          <summary className="cursor-pointer font-medium">+ Assign Club Member</summary>
          <form action={assignMember} className="mt-4 space-y-4">
            <label className="flex flex-col gap-1 text-sm">Confirmed account email<input name="email" type="email" required maxLength={254} className="rounded-md border bg-background px-3 py-2" /></label>
            <label className="flex flex-col gap-1 text-sm">Club<select name="club_id" required defaultValue="" className="rounded-md border bg-background px-3 py-2"><option value="" disabled>Select club</option>{(clubs ?? []).map(club => <option key={club.id} value={club.id}>{club.name}</option>)}</select></label>
            <label className="flex flex-col gap-1 text-sm">Role<select name="role" required defaultValue="" className="rounded-md border bg-background px-3 py-2"><option value="" disabled>Select role</option><option value="treasurer">Treasurer — transaction management</option><option value="auditor">Auditor — read only</option><option value="viewer">Viewer — read only</option></select></label>
            <p className="text-xs text-muted-foreground">Verify the member&apos;s identity and club appointment before assigning access. Assignments are audited.</p>
            <button className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">Assign Member</button>
          </form>
        </details>}
        {admin && membership && <p role="status" className="rounded-lg border p-3 text-sm">{membership === 'updated' ? 'Membership updated successfully.' : membership === 'success' ? 'Membership assigned successfully.' : membership === 'duplicate' ? 'This account already has a membership in the selected club.' : membership === 'invalid' ? 'Enter a valid email, club and role.' : 'Assignment could not be completed. Verify the confirmed account and try again.'}</p>}
        {admin && !clubError && <details className="rounded-xl border bg-card p-4">
          <summary className="cursor-pointer font-medium">Manage Club Members</summary>
          <div className="mt-4 space-y-4">
            {directory.error ? <p role="alert" className="text-sm text-destructive">Membership directory unavailable.</p> : memberRows.length === 0 ? <p className="text-sm text-muted-foreground">No manageable club memberships.</p> : memberRows.map(member => <section key={member.membership_id} className="space-y-3 rounded-lg border p-3">
              <p className="break-all font-medium">{member.email}</p>
              <p className="text-sm text-muted-foreground">{(clubs ?? []).find(c => c.id === member.club_id)?.name ?? 'Unknown club'} — {member.role}</p>
              <form action={changeMember} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="membership_id" value={member.membership_id} />
                <input type="hidden" name="operation" value="change" />
                <label className="flex flex-col gap-1 text-sm">New role<select name="role" defaultValue={member.role} className="rounded-md border bg-background px-3 py-2"><option value="treasurer">Treasurer</option><option value="auditor">Auditor</option><option value="viewer">Viewer</option></select></label>
                <button className="rounded-md border px-3 py-2 text-sm">Save role</button>
              </form>
              <form action={changeMember} className="flex flex-wrap items-center gap-3 border-t pt-3">
                <input type="hidden" name="membership_id" value={member.membership_id} />
                <input type="hidden" name="operation" value="remove" />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="confirm_remove" value="yes" required /> Confirm revocation of club access</label>
                <button className="rounded-md border px-3 py-2 text-sm text-destructive">Remove membership</button>
              </form>
            </section>)}
          </div>
        </details>}
        <form action="/clubs" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-1 flex-col gap-1 text-sm">Search clubs<input name="q" defaultValue={search} maxLength={100} type="search" placeholder="Club name or category" className="rounded-md border bg-background px-3 py-2" /></label>
          <button className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">Search</button>
        </form>
        {(membershipError || clubError) && <p role="alert" className="rounded-lg border p-4 text-destructive">Club directory could not be loaded.</p>}
        {incomplete && <p role="alert" className="rounded-lg border p-4 text-sm">Financial totals are unavailable because the complete transaction data could not be loaded.</p>}
        {unmatched.length > 0 && <aside role="status" className="space-y-1 rounded-lg border p-4 text-sm"><h2 className="font-semibold">Unmatched historical transactions</h2><p>{unmatched.length} visible active transactions do not match a registered club name. Their net balance of {money(unmatchedNet)} is excluded from club cards.</p><p className="text-muted-foreground">Review historical club associations before relying on club-level balances.</p></aside>}
        <p className="text-sm text-muted-foreground">{visible.length} matching clubs</p>
        <div className="grid gap-4 md:grid-cols-2">
          {visible.map(club => {
            const rows = (transactions ?? []).filter(t => canonicalName(t.club_name) === club.name)
            const income = rows.filter(t => t.type === 'INCOME').reduce((s,t) => s + Number(t.amount), 0)
            const expense = rows.filter(t => t.type === 'EXPENSE').reduce((s,t) => s + Number(t.amount), 0)
            const ambiguous = (clubs ?? []).filter(c => c.name === club.name).length !== 1
            return <section key={club.id} className="space-y-4 rounded-xl border bg-card p-5">
              <div><h2 className="text-lg font-semibold">{club.name}</h2><p className="text-sm text-muted-foreground">{club.category || 'Uncategorised'}</p></div>
              {incomplete || ambiguous ? <p className="text-sm text-muted-foreground">Financial totals unavailable.</p> : <dl className="grid grid-cols-2 gap-3 text-sm">
                <div><dt className="text-muted-foreground">Visible income</dt><dd className="font-medium tabular-nums">{money(income)}</dd></div>
                <div><dt className="text-muted-foreground">Visible expenses</dt><dd className="font-medium tabular-nums">{money(expense)}</dd></div>
                <div className="col-span-2 border-t pt-3"><dt className="text-muted-foreground">Visible net balance</dt><dd className="text-xl font-semibold tabular-nums">{money(income-expense)}</dd></div>
              </dl>}
            </section>
          })}
        </div>
        {!membershipError && !clubError && !visible.length && <p className="rounded-lg border p-8 text-center text-sm text-muted-foreground">No matching authorised clubs.</p>}
        <p className="text-xs text-muted-foreground">Totals include only transactions visible under your existing permissions, reconcile confirmed historical club names, and exclude voided entries. Historical names remain unchanged in transaction records. Administrator and legacy president memberships are protected from these controls.</p>
      </main>
    </AppShell>
  )
}
