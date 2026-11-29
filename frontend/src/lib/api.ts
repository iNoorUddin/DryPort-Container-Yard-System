/**
 * The ONLY file that talks to the backend. Every screen calls the functions at the bottom.
 * Names and fields match openapi.json (version 0.2.0) exactly, plus POST /auth/login from our login step.
 * The base URL comes from the environment variable NEXT_PUBLIC_API_URL (see .env.local.example).
 */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')

/* ------------------------------------------------------------------ types */
export type ApiRole = 'admin' | 'gate_officer' | 'yard_supervisor' | 'documentation_clerk' | 'billing_clerk'
export type CargoType = 'general' | 'hazardous' | 'refrigerated'
export type CustomsStatus = 'Pending' | 'Cleared' | 'On Hold'
export type StayStatus = 'Awaiting Location' | 'In Yard' | 'Released'

export interface LoginRequest { login_name: string; password: string }
export interface LoginResult { user_id: number; login_name: string; full_name: string; role: ApiRole }

export interface ContainerRow {
  stay_id: number; container_no: string; size_ft: number; cargo_type: string; stay_status: string
  customs_status: string | null; customer_name: string; gate_in_at: string; expected_pickup_date: string | null
  gate_out_at: string | null; zone_name: string | null; block_code: string | null; stack_no: number | null; tier_no: number | null
}
export interface ListContainersParams { status?: StayStatus; customs_status?: CustomsStatus; search?: string; limit?: number; offset?: number }

export interface LocationInfo {
  location_id: number; zone_name: string; zone_type: string; block_code: string; stack_id: number; stack_no: number; tier_no: number
}
export interface GateInRequest {
  user_id: number; container_no: string; size_ft: 20 | 40; cargo_type: CargoType
  hazard_class?: string | null; required_temp_c?: number | string | null; loaded_weight_kg: number | string
  bill_of_lading_no: string; transport_company_id: number; driver_id: number; truck_number: string
  expected_pickup_date?: string | null
}
export interface GateInResult {
  stay_id: number; container_no: string; stay_status: string; customs_status: string; leaving_date: string
  suggestion: LocationInfo | null; message: string
}
export interface PlaceRequest { user_id: number; location_id?: number | null; reason?: string | null }
export interface PlaceResult {
  stay_id: number; container_no: string; stay_status: string; location: LocationInfo
  suggested_location_id: number | null; overridden: boolean
}
export interface CustomsRequest {
  user_id: number; status: CustomsStatus; clearance_date?: string | null; clearance_ref_no?: string | null; reason?: string | null
}
export interface CustomsEntry {
  status: string; changed_at: string; changed_by: number; clearance_date: string | null; clearance_ref_no: string | null; reason: string | null
}
export interface CustomsResult { stay_id: number; container_no: string; current_status: string; history: CustomsEntry[] }
export interface AppointmentRequest {
  user_id: number; stay_id: number; slot_date: string; start_time: string
  transport_company_id: number; driver_id: number; truck_number: string
}
export interface AppointmentResult {
  appointment_id: number; stay_id: number; container_no: string; slot_date: string; start_time: string; end_time: string
  status: string; trucks_booked: number; max_trucks: number
}
export interface CheckItem { rule: string; ok: boolean | null; detail: string }
export interface ReleaseCheck {
  container_no: string; stay_id: number; stay_status: string; can_release: boolean
  extra_moves: number; blockers: string[]; checks: CheckItem[]
}

export interface UserRow { user_id: number; login_name: string; full_name: string; role: ApiRole; is_active: boolean; created_at: string }
export interface UserCreateRequest { user_id: number; login_name: string; full_name: string; role: ApiRole; password: string }
export interface UserActiveRequest { user_id: number; is_active: boolean }
export interface UserPasswordRequest { user_id: number; password: string }

/* ------------------------------------------------------------------ errors */
export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

/** FastAPI sends {detail: "text"} for our own errors and {detail: [{loc, msg}]} for validation errors (422). */
const messageOf = (status: number, body: unknown): string => {
  const d = (body as { detail?: unknown } | null)?.detail
  if (typeof d === 'string') return d
  if (Array.isArray(d) && d[0]?.msg) {
    const loc = Array.isArray(d[0].loc) ? String(d[0].loc[d[0].loc.length - 1]) : ''
    return (loc && loc !== 'body' ? loc + ': ' : '') + String(d[0].msg).replace(/^Value error, /, '')
  }
  return status === 401 ? 'Please sign in again.' : status === 403 ? 'You do not have access to that.' : 'Something went wrong (' + status + ').'
}

async function request<T>(path: string, method: 'GET' | 'POST' = 'GET', body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(0, 'Cannot reach the SmartPort server. Start the backend (uvicorn app.main:app --reload) and try again.')
  }
  let data: unknown = null
  try { data = await res.json() } catch { /* empty body */ }
  if (!res.ok) throw new ApiError(res.status, messageOf(res.status, data))
  return data as T
}

/* ------------------------------------------------------------------ endpoints (one function each) */
/** GET /health */
export const health = () => request<unknown>('/health')
/** POST /auth/login (added by our login step) */
export const login = (body: LoginRequest) => request<LoginResult>('/auth/login', 'POST', body)
/** GET /containers (limit is 1 to 200) */
export const listContainers = (p: ListContainersParams = {}) => {
  const q = new URLSearchParams()
  Object.entries(p).forEach(([k, v]) => { if (v !== undefined && v !== '') q.set(k, String(v)) })
  const s = q.toString()
  return request<ContainerRow[]>('/containers' + (s ? '?' + s : ''))
}
/** POST /gate-in (Gate Officer) */
export const gateIn = (body: GateInRequest) => request<GateInResult>('/gate-in', 'POST', body)
/** POST /stays/{stay_id}/place (Yard Supervisor). location_id empty = accept the suggestion. */
export const placeStay = (stayId: number, body: PlaceRequest) => request<PlaceResult>(`/stays/${stayId}/place`, 'POST', body)
/** POST /stays/{stay_id}/customs (Documentation Clerk) */
export const updateCustoms = (stayId: number, body: CustomsRequest) => request<CustomsResult>(`/stays/${stayId}/customs`, 'POST', body)
/** POST /appointments (Gate Officer) */
export const bookAppointment = (body: AppointmentRequest) => request<AppointmentResult>('/appointments', 'POST', body)
/** GET /containers/{container_no}/release-check */
export const releaseCheck = (containerNo: string, truckNumber?: string) =>
  request<ReleaseCheck>(`/containers/${encodeURIComponent(containerNo)}/release-check` + (truckNumber ? '?truck_number=' + encodeURIComponent(truckNumber) : ''))
/** GET /users (Admin). user_id is the Admin who asks. Added by our user-management step. */
export const listUsers = (adminId: number) => request<UserRow[]>('/users?user_id=' + adminId)
/** POST /users (Admin) */
export const createUser = (body: UserCreateRequest) => request<UserRow>('/users', 'POST', body)
/** POST /users/{id}/active (Admin): deactivate or activate */
export const setUserActive = (id: number, body: UserActiveRequest) => request<UserRow>(`/users/${id}/active`, 'POST', body)
/** POST /users/{id}/password (Admin): set a new password */
export const setUserPassword = (id: number, body: UserPasswordRequest) => request<UserRow>(`/users/${id}/password`, 'POST', body)
