import { ComponentType } from 'react'
import { Appointments, GateIn, Placement } from './Gate'
import { Containers, Dashboard, YardMap } from './Operations'
import { Customs, Reports, Users } from './Finance'
import { ReleaseCheck } from './Release'
import { Billing } from './Billing'
import { Profile } from './Profile'

/** Page id -> component. Page metadata (title, roles) lives in lib/data.ts. */
export const views: Record<string, ComponentType> = {
  dashboard: Dashboard, 'yard-map': YardMap, containers: Containers,
  'gate-in': GateIn, appointments: Appointments, 'release-check': ReleaseCheck, placement: Placement,
  customs: Customs, billing: Billing, reports: Reports, users: Users, profile: Profile,
}
