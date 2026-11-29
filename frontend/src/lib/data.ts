export type Role = 'A' | 'G' | 'Y' | 'D' | 'B'

export const R: Record<Role, string> = {
  A: 'Admin', G: 'Gate Officer', Y: 'Yard Supervisor', D: 'Documentation Clerk', B: 'Billing Clerk',
}
export const RD: Record<Role, string> = {
  A: 'The complete picture. Every operation under control.',
  G: 'Smooth arrivals. Safe releases. A gate that flows.',
  Y: 'The right slot. The right move. Every time.',
  D: 'Clear documents. Clear cargo. No loose ends.',
  B: 'Accurate charges. Settled dues. Confident releases.',
}
/** SVG path data for each role icon (24x24 viewBox). */
export const IC: Record<Role, string> = {
  A: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1zM9 12l2 2 4-4',
  G: 'M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2M15 18H9M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14M19 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM9 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  Y: 'M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73zM12 22V12M3.29 7 12 12l8.71-5M7.5 4.27l9 5.15',
  D: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7zM14 2v4a2 2 0 0 0 2 2h4M10 9H8M16 13H8M16 17H8',
  B: 'M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1ZM16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8M12 17.5v-11',
}

export interface PageDef { id: string; label: string; group: string; roles: string; desc: string }
const rows: [string, string, string, string, string][] = [
  ['dashboard', 'Dashboard', 'Operations', 'AGYDB', 'Your terminal, at a glance'],
  ['yard-map', 'Yard Map', 'Operations', 'AY', 'A live view of every stack'],
  ['containers', 'Containers', 'Operations', 'AGYDB', 'Track inventory and movements'],
  ['gate-in', 'Gate-In', 'Gate', 'G', 'Check in trucks and cargo'],
  ['appointments', 'Appointments', 'Gate', 'G', 'Book a pickup slot for a truck'],
  ['release-check', 'Release Check', 'Gate', 'AGY', 'Can this container leave? See every rule'],
  ['placement', 'Placement', 'Yard', 'Y', 'Put every container in its place'],
  ['customs', 'Customs', 'Customs', 'D', 'Update customs status and clearance'],
  ['reports', 'Reports', 'Reports', 'AB', 'Turn terminal data into decisions'],
  ['users', 'Users', 'Admin', 'A', 'Add users, deactivate them and set passwords'],
  ['profile', 'Profile', 'Admin', 'AGYDB', 'Your terminal identity'],
]
export const P: PageDef[] = rows.map(([id, label, group, roles, desc]) => ({ id, label, group, roles, desc }))
export const pagesFor = (r: Role) => P.filter((p) => p.roles.includes(r))
export const homeOf = () => 'dashboard'

export type Zone = 'General' | 'Hazardous' | 'Refrigerated'
export const ZONES: Zone[] = ['General', 'Hazardous', 'Refrigerated']
/** Yard layout, same as database/seed.sql: A1 has 4 stacks, A2 has 2, H1 has 2, R1 has 2 = 10 stacks, up to 4 tiers each = 40 locations. */
export const YARD_BLOCKS: { id: string; zone: Zone; stacks: number }[] = [
  { id: 'A1', zone: 'General', stacks: 4 }, { id: 'A2', zone: 'General', stacks: 2 }, { id: 'H1', zone: 'Hazardous', stacks: 2 }, { id: 'R1', zone: 'Refrigerated', stacks: 2 },
]
export const MAX_TIER = 4
export const STACKS = YARD_BLOCKS.reduce((n, b) => n + b.stacks, 0)
export const CAPACITY = STACKS * MAX_TIER
/** Free storage days before charges start (the backend sends the actual figure with every container). */
export const FREE_DAYS = 3
/** Amounts are PKR. */
export const pkr = (n: number) => 'PKR ' + Math.round(n).toLocaleString('en-US')
export const DAY = 86400000

export type StayStatus = 'Awaiting Location' | 'In Yard' | 'Released'
export type CustomsStatus = 'Pending' | 'Cleared' | 'On Hold'
/** One container stay, built from a row of GET /containers (see lib/store.ts). */
export interface Container {
  stayId: number; id: string; size: string; zone: Zone; cus: CustomsStatus; st: StayStatus
  block?: string; bay?: number; tier?: number      // bay = stack number - 1, tier = tier number - 1 (start at 0)
  slot: string          // e.g. A1-2-3 = block A1, stack 2, tier 3, or '-' when not placed
  at: number            // gate-in time (ms)
  leave?: number        // expected pick-up date (ms), optional
  rel?: number          // gate-out time (ms)
  consignee?: string    // customer name
}

/** Transport companies and their drivers, copied from database/seed.sql (our API has no list endpoint for them). */
export const TRANSPORT: { id: number; name: string; drivers: { id: number; name: string }[] }[] = [
  { id: 1, name: 'Karachi Freight Movers', drivers: [{ id: 1, name: 'Imran Shah' }, { id: 2, name: 'Farhan Qureshi' }] },
  { id: 2, name: 'Indus Haulage', drivers: [{ id: 3, name: 'Tariq Mehmood' }, { id: 4, name: 'Asif Raza' }] },
  { id: 3, name: 'Port Qasim Carriers', drivers: [{ id: 5, name: 'Nadeem Baloch' }, { id: 6, name: 'Shahid Khan' }] },
  { id: 4, name: 'Sea-to-Road Logistics', drivers: [{ id: 7, name: 'Rashid Ali' }] },
  { id: 5, name: 'Hub Transporters', drivers: [{ id: 8, name: 'Yasir Hussain' }] },
]

// Only used by the landing animation. No terminal data comes from here.
let seed = 11
export const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647

export const initialYard = (): number[][] => [[9, 5, 3], [7, 2], [8, 6, 4, 2], [3], [9, 7, 6], [5, 4], [8], [6, 3, 2]]
/** The ten chapters of the landing film: [line1, line2, body, status, location, _, dwell]. */
export const STORY: string[][] = [
  ['Born at sea.', 'Bound for better.', 'One container. Ten connected moments. Follow GMT-0042 from the first lift to the final mile.', 'On vessel', 'Berth B-3', '0', '0'],
  ['Crossing land.', 'Straight to the dry port.', 'Rail and truck shuttles carry cargo inland, so the seaport stays clear.', 'In transit', 'Rail shuttle', '0', '0'],
  ['At the gate.', 'Checked in, seconds.', 'The gate officer records the truck, the driver and the container, then lifts the barrier.', 'At gate', 'Gate 2', '0', '0'],
  ['Cleared,', 'not stuck.', 'Documents are verified and the hold clears. Nothing leaves without customs clearance and cleared dues.', 'Customs', 'Customs desk', '0', '1'],
  ['Buried', 'by chaos.', 'Stack it wrong and every pickup costs extra moves.', 'Buried', 'Bay 3, tier 1', '', '2'],
  ['Placed', 'by logic.', 'The optimizer scores every free slot and picks the one that blocks nothing.', 'Slot assigned', 'Bay 7, tier 2', '', '2'],
  ['A clear', 'lane ahead.', 'The crane lifts along a lane with nothing in its way, so the truck is never held up.', 'Lane clear', 'Yard lane 2', '0', '3'],
  ['First', 'in line.', 'Appointments are handled in time order, so the earliest pickup is served first.', 'Next in line', 'Bay 7, tier 2', '0', '4'],
  ['Paid', 'in full.', 'Three free days, then a daily storage charge in PKR. Dues clear and the release is approved.', 'Release ok', 'Billing', '0', '5'],
  ['Out', 'the gate.', 'Container GMT-0042 leaves with the customer. Every move was connected.', 'Released', 'Gate-out', '0', '5'],
]
export const CHIPS = [
  'Berth B-3 · vessel arriving', 'Rail shuttle · inland', 'Gate 2 · check-in', 'Customs · documents', 'Yard · bay 3',
  'Optimizer · best slot', 'Yard · clear lane', 'Appointments · earliest first', 'Billing · dues clear', 'Gate-out · released',
]
