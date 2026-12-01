"""List, change (move) and cancel pickup appointments (APT-4, APT-5, APT-7). Gate Officer only.
Booking a NEW appointment stays in routers/appointments.py (POST /appointments)."""
from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import get_db
from app.services.common import require_role
from app.services.helpers import for_update, setting, to_date, to_dt, to_time

router = APIRouter(prefix="/appointments", tags=["appointments"])


class AppointmentRow(BaseModel):
    appointment_id: int
    stay_id: int
    container_no: str
    slot_date: date
    start_time: time
    end_time: time
    status: str
    transport_company_id: int
    transport_company_name: str
    driver_id: int
    driver_name: str
    truck_number: str
    trucks_booked: int
    max_trucks: int


class AppointmentEditRequest(BaseModel):
    user_id: int
    slot_date: date
    start_time: time
    transport_company_id: int
    driver_id: int
    truck_number: str = Field(min_length=1, max_length=20)      # APT-6: the truck is compulsory


class AppointmentCancelRequest(BaseModel):
    user_id: int


_SELECT = """
SELECT a.appointment_id, a.stay_id, c.container_no, t.slot_date, t.start_time, t.end_time, a.status,
       a.transport_company_id, tc.name AS transport_company_name, a.driver_id, d.full_name AS driver_name,
       a.truck_number, t.max_trucks,
       (SELECT COUNT(*) FROM appointments x
         WHERE x.time_slot_id = a.time_slot_id AND x.status IN ('Booked','Arrived')) AS trucks_booked
FROM appointments a
JOIN stays s               ON s.stay_id = a.stay_id
JOIN containers c          ON c.container_id = s.container_id
JOIN time_slots t          ON t.time_slot_id = a.time_slot_id
JOIN transport_companies tc ON tc.transport_company_id = a.transport_company_id
JOIN drivers d             ON d.driver_id = a.driver_id
"""


def _get(db: Session, appointment_id: int) -> AppointmentRow | None:
    row = db.execute(text(_SELECT + " WHERE a.appointment_id = :id"), {"id": appointment_id}).mappings().first()
    return AppointmentRow(**row) if row else None


def _check_company_driver(db: Session, company_id: int, driver_id: int) -> None:
    if db.execute(text("SELECT 1 FROM transport_companies WHERE transport_company_id = :i"), {"i": company_id}).first() is None:
        raise HTTPException(status_code=404, detail="Transport company not found")
    owner = db.execute(text("SELECT transport_company_id FROM drivers WHERE driver_id = :i"), {"i": driver_id}).scalar()
    if owner is None or owner != company_id:
        raise HTTPException(status_code=400, detail="Driver not found or not working for this transport company")


def _slot_for(db: Session, slot_date: date, start: time, exclude_id: int) -> int:
    """Checks the new slot (APT-2, APT-5) and returns its time_slot_id (creates the slot row if needed)."""
    if datetime.combine(slot_date, start) <= datetime.now():
        raise HTTPException(status_code=422, detail="The new slot cannot be in the past (APT-5)")
    work_start = to_time(setting(db, "work_start_time", "08:00"))
    work_end = to_time(setting(db, "work_end_time", "18:00"))
    length = int(setting(db, "slot_length_minutes", "60"))
    mins = lambda t: t.hour * 60 + t.minute
    offset = mins(start) - mins(work_start)
    if offset < 0 or offset % length != 0 or mins(start) + length > mins(work_end):
        raise HTTPException(status_code=422, detail=(
            f"Slots are {length} minutes long, between {work_start:%H:%M} and {work_end:%H:%M} (APT-2)"))
    end = (datetime.combine(slot_date, start) + timedelta(minutes=length)).time()
    params = {"d": slot_date, "s": start}
    find = "SELECT time_slot_id, max_trucks FROM time_slots WHERE slot_date = :d AND start_time = :s"
    slot = db.execute(text(find), params).mappings().first()
    if slot is None:
        db.execute(text("INSERT INTO time_slots (slot_date, start_time, end_time, max_trucks) "
                        "VALUES (:d, :s, :e, :m) ON CONFLICT (slot_date, start_time) DO NOTHING"),
                   {**params, "e": end, "m": int(setting(db, "max_trucks_per_slot", "10"))})
    slot = db.execute(text(find + for_update(db)), params).mappings().first()      # lock: two clerks cannot overfill
    booked = db.execute(text("SELECT COUNT(*) FROM appointments WHERE time_slot_id = :t AND status IN ('Booked','Arrived') "
                             "AND appointment_id <> :x"), {"t": slot["time_slot_id"], "x": exclude_id}).scalar()
    if booked >= slot["max_trucks"]:
        raise HTTPException(status_code=409, detail=f"That slot is full ({booked} of {slot['max_trucks']} trucks)")
    return slot["time_slot_id"]


def _load_changeable(db: Session, appointment_id: int):
    """The appointment row (locked), only if it can still be changed (APT-7)."""
    row = db.execute(text(
        "SELECT a.appointment_id, a.status, t.slot_date, t.start_time FROM appointments a "
        "JOIN time_slots t ON t.time_slot_id = a.time_slot_id WHERE a.appointment_id = :id" + for_update(db)),
        {"id": appointment_id}).mappings().first()
    if row is None:
        raise HTTPException(status_code=404, detail="Appointment not found")
    if row["status"] != "Booked":
        raise HTTPException(status_code=409, detail=f"Only a 'Booked' appointment can be changed (this one is '{row['status']}')")
    if datetime.combine(to_date(row["slot_date"]), to_time(row["start_time"])) <= datetime.now():
        raise HTTPException(status_code=409, detail="This slot has already started, so the appointment can no longer be changed (APT-7)")
    return row


@router.get("", response_model=list[AppointmentRow])
def list_appointments(status: str | None = None, limit: int = 200, db: Session = Depends(get_db)):
    sql = _SELECT + (" WHERE a.status = :st" if status else "") + \
        " ORDER BY t.slot_date DESC, t.start_time DESC, a.appointment_id DESC LIMIT :n"
    rows = db.execute(text(sql), {"st": status, "n": max(1, min(limit, 500))}).mappings().all()
    return [AppointmentRow(**r) for r in rows]


@router.put("/{appointment_id}", response_model=AppointmentRow)
def edit_appointment(appointment_id: int, body: AppointmentEditRequest, db: Session = Depends(get_db)):
    require_role(db, body.user_id, {"gate_officer"})                               # USR-3
    _load_changeable(db, appointment_id)
    _check_company_driver(db, body.transport_company_id, body.driver_id)
    slot_id = _slot_for(db, body.slot_date, body.start_time, appointment_id)
    db.execute(text("UPDATE appointments SET time_slot_id = :t, transport_company_id = :c, driver_id = :d, truck_number = :n "
                    "WHERE appointment_id = :id"),
               {"t": slot_id, "c": body.transport_company_id, "d": body.driver_id, "n": body.truck_number.strip(), "id": appointment_id})
    db.commit()
    return _get(db, appointment_id)


@router.post("/{appointment_id}/cancel", response_model=AppointmentRow)
def cancel_appointment(appointment_id: int, body: AppointmentCancelRequest, db: Session = Depends(get_db)):
    require_role(db, body.user_id, {"gate_officer"})
    _load_changeable(db, appointment_id)
    db.execute(text("UPDATE appointments SET status = 'Cancelled', cancelled_at = :now WHERE appointment_id = :id"),
               {"now": datetime.now(), "id": appointment_id})                      # APT-7: stays in history
    db.commit()
    return _get(db, appointment_id)
