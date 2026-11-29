"""Builds the DSA Yard (stacks in memory) from database rows.
PostgreSQL is the single source of truth: the Yard is rebuilt on every request."""
from collections import defaultdict
from dataclasses import dataclass

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.dsa.models import Container as DsaContainer
from app.dsa.models import Location, compute_leaving_date
from app.dsa.stack import YardStack as DsaStack
from app.dsa.yard import Yard
from app.models import (Appointment, Container, Stay, TimeSlot, YardBlock, YardLocation,
                        YardStack, YardZone)
from app.schemas import LocationInfo

ACTIVE_APPOINTMENT = ("Booked", "Arrived")        # APT-4: these count as "active"


@dataclass
class YardSnapshot:
    yard: Yard
    location_id_of: dict        # (stack_id, tier_no) -> yard_locations.location_id


def load_yard(db: Session) -> YardSnapshot:
    # 1. all stacks with their zone type
    stack_rows = db.execute(
        select(YardStack.stack_id, YardStack.container_size_ft, YardStack.max_height, YardZone.zone_type)
        .select_from(YardStack)
        .join(YardBlock, YardBlock.block_id == YardStack.block_id)
        .join(YardZone, YardZone.zone_id == YardBlock.zone_id)
        .order_by(YardStack.stack_id)).all()

    # 2. (stack, tier) -> location_id, because the DSA only knows stack and tier
    location_id_of = {
        (r.stack_id, r.tier_no): r.location_id
        for r in db.execute(select(YardLocation.location_id, YardLocation.stack_id, YardLocation.tier_no))}

    # 3. appointment date of each stay (used for the leaving date, PLC-1)
    appt_date = dict(db.execute(
        select(Appointment.stay_id, TimeSlot.slot_date)
        .select_from(Appointment)
        .join(TimeSlot, TimeSlot.time_slot_id == Appointment.time_slot_id)
        .where(Appointment.status.in_(ACTIVE_APPOINTMENT))).all())

    # 4. containers in the yard, lowest tier first, so each list is a stack bottom -> top
    in_yard = db.execute(
        select(Stay, Container.container_no, Container.size_ft, YardLocation.stack_id)
        .select_from(Stay)
        .join(Container, Container.container_id == Stay.container_id)
        .join(YardLocation, YardLocation.location_id == Stay.current_location_id)
        .where(Stay.stay_status == "In Yard")
        .order_by(YardLocation.stack_id, YardLocation.tier_no)).all()

    by_stack = defaultdict(list)
    for stay, container_no, size_ft, stack_id in in_yard:
        leaving = compute_leaving_date(stay.gate_in_at.date(), stay.free_days,
                                       appt_date.get(stay.stay_id), stay.expected_pickup_date)
        by_stack[stack_id].append(
            DsaContainer(container_no, size_ft, stay.cargo_type, float(stay.loaded_weight_kg), leaving))

    stacks = [DsaStack(stack_id=r.stack_id, zone_type=r.zone_type, size_ft=r.container_size_ft,
                       max_height=r.max_height, containers=by_stack.get(r.stack_id, []))
              for r in stack_rows]
    return YardSnapshot(Yard(stacks), location_id_of)


def location_id_for(snapshot: YardSnapshot, loc: Location) -> int:
    """Turns a DSA Location (stack, tier) into yard_locations.location_id."""
    try:
        return snapshot.location_id_of[(loc.stack_id, loc.tier_no)]
    except KeyError:
        raise HTTPException(status_code=500,
                            detail=f"yard_locations has no row for stack {loc.stack_id}, tier {loc.tier_no}")


def describe_location(db: Session, location_id: int) -> LocationInfo:
    row = db.execute(
        select(YardLocation.location_id, YardLocation.tier_no, YardStack.stack_id, YardStack.stack_no,
               YardBlock.block_code, YardZone.name.label("zone_name"), YardZone.zone_type)
        .select_from(YardLocation)
        .join(YardStack, YardStack.stack_id == YardLocation.stack_id)
        .join(YardBlock, YardBlock.block_id == YardStack.block_id)
        .join(YardZone, YardZone.zone_id == YardBlock.zone_id)
        .where(YardLocation.location_id == location_id)).one()
    return LocationInfo(**row._mapping)