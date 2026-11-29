"""POST /appointments: book a pickup slot (max trucks per slot is enforced here, APT-2)."""
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Appointment, Container, Driver, Stay, TimeSlot, TransportCompany
from app.schemas import AppointmentRequest, AppointmentResult
from app.services.common import get_setting_int, get_setting_time, require_role
from app.services.yard_loader import ACTIVE_APPOINTMENT

router = APIRouter(tags=["appointments"])


def _minutes(t) -> int:
    return t.hour * 60 + t.minute


@router.post("/appointments", response_model=AppointmentResult, status_code=201)
def book_appointment(body: AppointmentRequest, db: Session = Depends(get_db)):
    user = require_role(db, body.user_id, {"gate_officer"})                       # APT-1, USR-3

    # Lock the stay so two clerks cannot book it at the same moment (APT-4)
    stay = db.scalar(select(Stay).where(Stay.stay_id == body.stay_id).with_for_update())
    if stay is None:
        raise HTTPException(status_code=404, detail="Stay not found")
    if stay.stay_status != "In Yard":                                             # APT-3 (customs may still be Pending)
        raise HTTPException(status_code=409, detail=f"Only containers 'In Yard' can be booked; this one is '{stay.stay_status}' (APT-3)")
    active = db.scalar(select(Appointment.appointment_id).where(
        Appointment.stay_id == stay.stay_id, Appointment.status.in_(ACTIVE_APPOINTMENT)))
    if active is not None:                                                        # APT-4
        raise HTTPException(status_code=409, detail="This container already has an active appointment (APT-4)")

    # APT-6: who will collect it
    driver = db.get(Driver, body.driver_id)
    if db.get(TransportCompany, body.transport_company_id) is None:
        raise HTTPException(status_code=404, detail="Transport company not found")
    if driver is None or driver.transport_company_id != body.transport_company_id:
        raise HTTPException(status_code=400, detail="Driver not found or not working for this transport company")

    # APT-2: slot must be a real slot inside working hours
    slot_len = get_setting_int(db, "slot_length_minutes")
    work_start = get_setting_time(db, "work_start_time")
    work_end = get_setting_time(db, "work_end_time")
    start = _minutes(body.start_time)
    if (body.start_time.second != 0 or start < _minutes(work_start) or start + slot_len > _minutes(work_end)
            or (start - _minutes(work_start)) % slot_len != 0):
        raise HTTPException(
            status_code=422,
            detail=(f"Slots are {slot_len} minutes long between {work_start:%H:%M} and {work_end:%H:%M}; "
                    f"start_time must be a slot start such as {work_start:%H:%M} (APT-2)"))

    slot_start = datetime.combine(body.slot_date, body.start_time)
    if slot_start < datetime.now():                                               # APT-5
        raise HTTPException(status_code=422, detail="An appointment cannot be booked for a past time (APT-5)")

    # Get-or-create the time slot row, then lock it so the truck count below cannot be raced.
    # "ON CONFLICT DO NOTHING" = if the slot row already exists, do nothing.
    db.execute(pg_insert(TimeSlot).values(
        slot_date=body.slot_date, start_time=body.start_time,
        end_time=(slot_start + timedelta(minutes=slot_len)).time(),
        max_trucks=get_setting_int(db, "max_trucks_per_slot"),                    # snapshot of the setting
    ).on_conflict_do_nothing(index_elements=["slot_date", "start_time"]))
    slot = db.scalar(select(TimeSlot).where(TimeSlot.slot_date == body.slot_date,
                                            TimeSlot.start_time == body.start_time).with_for_update())

    booked = db.scalar(select(func.count()).select_from(Appointment).where(
        Appointment.time_slot_id == slot.time_slot_id, Appointment.status.in_(ACTIVE_APPOINTMENT)))
    if booked >= slot.max_trucks:                                                 # APT-2: max trucks per slot
        raise HTTPException(status_code=409, detail=f"This slot is full: {booked} of {slot.max_trucks} trucks (APT-2)")

    try:
        appointment = Appointment(stay_id=stay.stay_id, time_slot_id=slot.time_slot_id,
                                  transport_company_id=body.transport_company_id, driver_id=body.driver_id,
                                  truck_number=body.truck_number, status="Booked", booked_by=user.user_id)
        db.add(appointment)
        db.flush()
        appointment_id = appointment.appointment_id
        db.commit()
    except IntegrityError:                                                        # APT-4: DB safety net
        db.rollback()
        raise HTTPException(status_code=409, detail="This container already has an active appointment (APT-4)")

    container = db.get(Container, stay.container_id)
    return AppointmentResult(appointment_id=appointment_id, stay_id=body.stay_id,
                             container_no=container.container_no, slot_date=slot.slot_date,
                             start_time=slot.start_time, end_time=slot.end_time, status="Booked",
                             trucks_booked=booked + 1, max_trucks=slot.max_trucks)