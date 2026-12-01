import { useSyncExternalStore } from 'react'
import { Container, CustomsStatus, P, Role, StayStatus, Zone, homeOf } from './data'
import * as server from './api'
import { ApiError } from './api'

export type Drawer = { kind: 'detail'; i: number } | { kind: 'ticket'; id: number } | null
export interface SessionUser { id: number; n: string; login: string; r: Role }

/** Everything the terminal shows. The SERVER (database) is the source of truth: C is a cache of GET /containers. */
export interface State {
  role: Role | null; user: SessionUser | null; next: string | null
  C: Container[]
  appointments: server.AppointmentRow[]            // GET /appointments
  lookups: server.Lookups                          // GET /lookups: transport companies, drivers, bills of lading
  suggestions: Record<number, server.LocationInfo> // location suggested at gate-in, by stay_id (this session only)
  online: boolean
  toast: { msg: string; bad: boolean; k: number } | null
  drawer: Drawer
}

const browser = typeof window !== 'undefined'
const readUser = (): SessionUser | null => {
  if (!browser) return null
  try {
    const u = JSON.parse(window.sessionStorage.getItem('sp') || 'null')?.user   // ignore sessions saved by the old version
    return u && typeof u.id === 'number' && u.r ? (u as SessionUser) : null
  } catch { return null }
}
const saved = readUser()

let state: State = {
  role: saved?.r ?? null, user: saved, next: null, C: [], appointments: [], lookups: { transport_companies: [], consignments: [] }, suggestions: {}, online: true, toast: null, drawer: null,
}
const subs = new Set<() => void>()
const persist = () => { try { sessionStorage.setItem('sp', JSON.stringify({ user: state.user })) } catch { /* ignore */ } }
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; persist(); subs.forEach((f) => f()) }
const serverState: State = { ...state, role: null, user: null }
export const useStore = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => state, () => serverState)
export const getState = () => state

let toastTimer = 0
export const toast = (msg: string, bad = false) => {
  set({ toast: { msg, bad, k: Date.now() } })
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => set({ toast: null }), 2600)
}

/* ------------------------------------------------------------------ server rows -> screen data */
const ROLE_OF: Record<server.ApiRole, Role> = { admin: 'A', gate_officer: 'G', yard_supervisor: 'Y', documentation_clerk: 'D', billing_clerk: 'B' }
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const dayMs = (d: string | null) => (d ? new Date(d + 'T12:00').getTime() : undefined)

const toContainer = (r: server.ContainerRow): Container => {
  const placed = r.block_code !== null && r.stack_no !== null && r.tier_no !== null
  return {
    stayId: r.stay_id, id: r.container_no, size: r.size_ft + ' ft', zone: cap(r.cargo_type) as Zone,
    cus: (r.customs_status ?? 'Pending') as CustomsStatus, st: r.stay_status as StayStatus,
    block: r.block_code ?? undefined, bay: r.stack_no !== null ? r.stack_no - 1 : undefined, tier: r.tier_no !== null ? r.tier_no - 1 : undefined,
    slot: placed ? `${r.block_code}-${r.stack_no}-${r.tier_no}` : '-',
    at: new Date(r.gate_in_at).getTime(), leave: dayMs(r.expected_pickup_date),
    rel: r.gate_out_at ? new Date(r.gate_out_at).getTime() : undefined, consignee: r.customer_name,
  }
}

const PAGE = 200   // the API allows at most 200 rows per request
async function loadAll(): Promise<server.ContainerRow[]> {
  const all: server.ContainerRow[] = []
  for (let offset = 0; offset < 5000; offset += PAGE) {
    const part = await server.listContainers({ limit: PAGE, offset })
    all.push(...part)
    if (part.length < PAGE) break
  }
  return all
}

let lastSync = ''
/** Pulls the latest containers. Cheap to call; only re-renders when something changed. */
export async function refresh(): Promise<void> {
  if (!state.user) return
  try {
    const rows = await loadAll()
    if (!state.user) return
    const [appts, lk] = await Promise.all([server.listAppointments().catch(() => null), server.lookups().catch(() => null)])
    const sig = JSON.stringify([rows, appts, lk])
    if (sig === lastSync && state.online) return
    lastSync = sig
    set({ C: rows.map(toContainer), appointments: appts ?? state.appointments, lookups: lk ?? state.lookups, online: true })
  } catch (e) {
    if (e instanceof ApiError && e.status === 0 && state.online) set({ online: false })
  }
}

let timer = 0
const startSync = () => {
  if (!browser) return
  stopSync()
  void refresh()
  timer = window.setInterval(() => { if (!document.hidden) void refresh() }, 8000)
}
const stopSync = () => { clearInterval(timer); timer = 0 }
if (browser) {
  window.addEventListener('focus', () => { if (state.user) void refresh() })
  if (state.user) startSync()
}

/** Runs one API call, refreshes the container list and shows errors as toasts. Returns the response, or null when it failed. */
async function call<T>(fn: () => Promise<T>, okMsg?: (r: T) => string, reload = true): Promise<T | null> {
  try {
    const r = await fn()
    if (reload) { lastSync = ''; await refresh() }
    if (okMsg) toast(okMsg(r))
    return r
  } catch (e) {
    // 401 = the backend does not know this user (any more): go back to the login page
    if (e instanceof ApiError && e.status === 401) { actions.signOut(); toast('Your session ended. Please sign in again.', true); return null }
    toast(e instanceof Error ? e.message : 'Something went wrong.', true)
    return null
  }
}

const uid = () => state.user?.id ?? 0
const nextFor = (r: Role) => {
  const p = P.find((x) => x.id === state.next)
  return p && p.roles.includes(r) ? p.id : homeOf()
}

export interface GateInForm {
  container_no: string; size_ft: 20 | 40; cargo_type: server.CargoType; hazard_class?: string; required_temp_c?: number
  loaded_weight_kg: number; bill_of_lading_no: string; transport_company_id: number; driver_id: number; truck_number: string
  expected_pickup_date?: string
}
export interface CustomsForm { status: CustomsStatus; clearance_date?: string; clearance_ref_no?: string; reason?: string }
export type AppointmentEditForm = Omit<AppointmentForm, 'stay_id'>
export interface PaymentForm { amount: number; method: server.PaymentMethod; payment_date?: string; reference_no?: string }
export interface AppointmentForm { stay_id: number; slot_date: string; start_time: string; transport_company_id: number; driver_id: number; truck_number: string }

export const actions = {
  /** Resolves to an error message, or the page to open after signing in. */
  async signIn(login: string, pw: string): Promise<{ error?: string; to?: string }> {
    const name = login.trim()
    if (!name) return { error: 'Enter your login name.' }
    if (!pw) return { error: 'Enter your password.' }
    try {
      const r = await server.login({ login_name: name, password: pw })
      const role = ROLE_OF[r.role]
      if (!role) return { error: 'This account has an unknown role: ' + r.role }
      const user: SessionUser = { id: r.user_id, n: r.full_name, login: r.login_name, r: role }
      lastSync = ''
      const to = nextFor(role)
      set({ role, user, next: null, C: [], appointments: [], suggestions: {}, online: true })
      startSync()
      toast('Welcome, ' + user.n)
      return { to }
    } catch (e) { return { error: e instanceof Error ? e.message : 'Could not sign in.' } }
  },
  signOut() {
    stopSync(); lastSync = ''
    set({ role: null, user: null, C: [], appointments: [], suggestions: {}, drawer: null, online: true })
  },
  setNext(next: string | null) { set({ next }) },
  openDrawer(d: Drawer) { set({ drawer: d }) },
  closeDrawer() { set({ drawer: null }) },

  /** POST /gate-in. Saves the stay and returns the suggested location. */
  async gateIn(f: GateInForm): Promise<server.GateInResult | null> {
    const r = await call(() => server.gateIn({
      user_id: uid(), container_no: f.container_no, size_ft: f.size_ft, cargo_type: f.cargo_type,
      hazard_class: f.cargo_type === 'hazardous' ? f.hazard_class || null : null,
      required_temp_c: f.cargo_type === 'refrigerated' ? f.required_temp_c ?? null : null,
      loaded_weight_kg: f.loaded_weight_kg, bill_of_lading_no: f.bill_of_lading_no.trim(),
      transport_company_id: f.transport_company_id, driver_id: f.driver_id, truck_number: f.truck_number.trim(),
      expected_pickup_date: f.expected_pickup_date || null,
    }), (x) => x.container_no + ' gated in')
    if (r?.suggestion) set({ suggestions: { ...state.suggestions, [r.stay_id]: r.suggestion } })
    return r
  },
  /** POST /stays/{id}/place with no location_id: the backend uses its own suggestion. */
  placeStay(stayId: number, reason?: string) {
    return call(() => server.placeStay(stayId, { user_id: uid(), location_id: null, reason: reason || null }), (x) => x.container_no + ' placed')
  },
  /** POST /stays/{id}/customs */
  updateCustoms(stayId: number, f: CustomsForm) {
    return call(() => server.updateCustoms(stayId, {
      user_id: uid(), status: f.status, clearance_date: f.clearance_date || null, clearance_ref_no: f.clearance_ref_no?.trim() || null, reason: f.reason?.trim() || null,
    }), (x) => x.container_no + ': customs ' + x.current_status)
  },
  /** POST /appointments */
  bookAppointment(f: AppointmentForm) {
    return call(() => server.bookAppointment({ user_id: uid(), ...f }), (x) => 'Booked ' + x.container_no + ' at ' + x.start_time.slice(0, 5))
  },
  /** PUT /appointments/{id}: move or change an appointment (APT-7) */
  editAppointment(id: number, f: AppointmentEditForm) {
    return call(() => server.editAppointment(id, { user_id: uid(), ...f }), (x) => 'Appointment ' + x.appointment_id + ' updated')
  },
  /** POST /appointments/{id}/cancel */
  cancelAppointment(id: number) {
    return call(() => server.cancelAppointment(id, { user_id: uid() }), (x) => 'Appointment ' + x.appointment_id + ' cancelled')
  },
  /** Billing: GET /charges, GET /invoices, POST invoice, payment, cancel */
  listCharges() { return call(() => server.listCharges(), undefined, false) },
  listInvoices() { return call(() => server.listInvoices(), undefined, false) },
  createInvoice(stayId: number) {
    return call(() => server.createInvoice(stayId, { user_id: uid() }), (x) => 'Invoice ' + x.invoice_no + ' created', false)
  },
  addPayment(invoiceId: number, f: PaymentForm) {
    return call(() => server.addPayment(invoiceId, { user_id: uid(), ...f }), (x) => 'Payment saved. Invoice ' + x.invoice_no + ' is ' + x.status, false)
  },
  cancelInvoice(invoiceId: number) {
    return call(() => server.cancelInvoice(invoiceId, { user_id: uid() }), (x) => 'Invoice ' + x.invoice_no + ' cancelled', false)
  },
  /** POST /containers/{no}/gate-out (Gate Officer) */
  gateOut(containerNo: string, truck: string) {
    return call(() => server.gateOut(containerNo, { user_id: uid(), truck_number: truck.trim() }), (x) => x.message)
  },
  /** Admin: GET /users */
  listUsers() { return call(() => server.listUsers(uid()), undefined, false) },
  /** Admin: POST /users */
  createUser(f: { login_name: string; full_name: string; role: server.ApiRole; password: string }) {
    return call(() => server.createUser({ user_id: uid(), ...f }), (x) => 'User ' + x.login_name + ' created', false)
  },
  /** Admin: POST /users/{id}/active */
  setUserActive(id: number, is_active: boolean) {
    return call(() => server.setUserActive(id, { user_id: uid(), is_active }), (x) => x.login_name + (x.is_active ? ' activated' : ' deactivated'), false)
  },
  /** Admin: POST /users/{id}/password */
  setUserPassword(id: number, password: string) {
    return call(() => server.setUserPassword(id, { user_id: uid(), password }), (x) => 'Password changed for ' + x.login_name, false)
  },
  /** GET /containers/{no}/release-check (nothing is changed on the server). */
  async releaseCheck(containerNo: string, truck?: string): Promise<server.ReleaseCheck | null> {
    try { return await server.releaseCheck(containerNo, truck) } catch (e) {
      toast(e instanceof Error ? e.message : 'Something went wrong.', true)
      return null
    }
  },
}
