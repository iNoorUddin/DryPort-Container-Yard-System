"""POST /containers/{container_no}/gate-out (Gate Officer): release a container (OUT-1 to OUT-5).

1. Checks every release condition (OUT-1) and lists what is missing.
2. Finds the containers above it (PLC-7), chooses new places for them with the same placement rules (MOV-5),
   and records them as relocations that were caused by this release (MOV-2).
3. Saves everything in ONE transaction (DAT-6): stay Released, location free, appointment Completed, movements logged."""
from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.dsa.placement import suggest_location
from app.services.common import get_max_weights, require_role
from app.services.helpers import for_update, to_date
from app.services.yard_loader import load_yard, location_id_for

router = APIRouter(tags=["release"])


class GateOutRequest(BaseModel):
    user_id: int
    truck_number: str = Field(min_length=1, max_length=20)        # OUT-1: the arriving truck must match the appointment


class Relocation(BaseModel):
    container_no: str
    from_slot: str
    to_slot: str


class GateOutResult(BaseModel):
    container_no: str
    stay_id: int
    stay_status: str
    gate_out_at: datetime
    truck_number: str
    driver_name: str
    invoice_no: str
    appointment_id: int
    extra_moves: int
    relocations: list[Relocation]
    message: str


def _slot(db: Session, location_id: int) -> str:
    """Readable place of a location, e.g. A1-2-3 = block A1, stack 2, tier 3."""
    r = db.execute(text("SELECT b.block_code, s.stack_no, l.tier_no FROM yard_locations l "
                        "JOIN yard_stacks s ON s.stack_id = l.stack_id JOIN yard_blocks b ON b.block_id = s.block_id "
                        "WHERE l.location_id = :i"), {"i": location_id}).mappings().first()
    return f"{r['block_code']}-{r['stack_no']}-{r['tier_no']}"


@router.post("/containers/{container_no}/gate-out", response_model=GateOutResult)
def gate_out(container_no: str, body: GateOutRequest, db: Session = Depends(get_db)):
    user = require_role(db, body.user_id, {"gate_officer"})                        # USR-3
    stay = db.execute(text(
        "SELECT s.stay_id, s.stay_status, s.current_location_id FROM stays s JOIN containers c ON c.container_id = s.container_id "
        "WHERE c.container_no = :n AND s.stay_status <> 'Released'" + for_update(db)), {"n": container_no}).mappings().first()
    if stay is None:
        raise HTTPException(status_code=404, detail="No container with this number is in the terminal")
    if stay["stay_status"] != "In Yard":
        raise HTTPException(status_code=409, detail=f"{container_no} is '{stay['stay_status']}'; only a container that is In Yard can be released (OUT-1)")
    stay_id, today = stay["stay_id"], datetime.now().date()

    # ---- OUT-1: every condition, all problems listed together ----
    problems = []
    customs = db.execute(text("SELECT status FROM customs_records WHERE stay_id = :i ORDER BY changed_at DESC, customs_record_id DESC LIMIT 1"),
                         {"i": stay_id}).scalar()
    if customs != "Cleared":
        problems.append(f"customs is '{customs}', it must be Cleared (CUS-6)")
    appt = db.execute(text(
        "SELECT a.appointment_id, a.truck_number, a.driver_id, t.slot_date, d.full_name AS driver_name FROM appointments a "
        "JOIN time_slots t ON t.time_slot_id = a.time_slot_id JOIN drivers d ON d.driver_id = a.driver_id "
        "WHERE a.stay_id = :i AND a.status IN ('Booked','Arrived')"), {"i": stay_id}).mappings().first()
    if appt is None:
        problems.append("there is no active appointment")
    elif to_date(appt["slot_date"]) != today:
        problems.append(f"the appointment is on {to_date(appt['slot_date'])}, not today")
    elif appt["truck_number"].strip().upper() != body.truck_number.strip().upper():
        problems.append(f"truck {body.truck_number.strip()} does not match the appointment (truck {appt['truck_number']})")
    inv = db.execute(text("SELECT invoice_no, status, invoice_date FROM invoices WHERE stay_id = :i AND status <> 'Cancelled'"),
                     {"i": stay_id}).mappings().first()
    if inv is None:
        problems.append("there is no invoice yet")
    elif inv["status"] != "Paid":
        problems.append(f"invoice {inv['invoice_no']} is '{inv['status']}', it must be Paid")
    if problems:
        raise HTTPException(status_code=409, detail=f"Cannot release {container_no}: " + "; ".join(problems))

    # ---- PLC-7, MOV-5: dig out the blockers and choose new places for them ----
    if for_update(db):
        db.execute(text("SELECT stack_id FROM yard_stacks" + for_update(db)))        # YRD-9: lock the yard
    snapshot = load_yard(db)
    yard = snapshot.yard
    here = yard.locate(container_no)
    if here is None:
        raise HTTPException(status_code=409, detail="The yard layout does not contain this container")
    where = {r["container_no"]: (r["stay_id"], r["current_location_id"]) for r in db.execute(text(
        "SELECT c.container_no, s.stay_id, s.current_location_id FROM stays s JOIN containers c ON c.container_id = s.container_id "
        "WHERE s.stay_status = 'In Yard'")).mappings().all()}
    blockers = yard.blockers(container_no)                                          # top first
    for _ in blockers:
        yard.remove_top(here.stack_id)
    yard.release(container_no)
    plan = []                                                                       # bottom first
    try:
        for b in reversed(blockers):
            new = suggest_location(yard, b, get_max_weights(db))
            loc = yard.place(b, new.stack_id if new else here.stack_id)             # the old stack always has room (MOV-5)
            plan.append((b.container_no, location_id_for(snapshot, loc)))
    except ValueError as err:
        raise HTTPException(status_code=409, detail=f"Could not find new places for the containers above it: {err}")

    # ---- save everything together (DAT-6) ----
    now = datetime.now()
    try:
        db.execute(text("UPDATE stays SET stay_status = 'Released', current_location_id = NULL, gate_out_at = :now, "
                        "out_truck_number = :truck, out_driver_id = :drv, gate_out_by = :u WHERE stay_id = :i"),
                   {"now": now, "truck": body.truck_number.strip(), "drv": appt["driver_id"], "u": user.user_id, "i": stay_id})
        relocations = []
        for no, to_id in plan:                                                      # bottom first: each target cell is free by then
            sid, from_id = where[no]
            db.execute(text("UPDATE stays SET current_location_id = :to WHERE stay_id = :i"), {"to": to_id, "i": sid})
            db.execute(text("INSERT INTO movements (stay_id, movement_type, from_location_id, to_location_id, suggested_location_id, "
                            "caused_by_stay_id, moved_at, reason, moved_by) VALUES (:s, 'Relocation', :f, :t, :t, :c, :now, :r, :u)"),
                       {"s": sid, "f": from_id, "t": to_id, "c": stay_id, "now": now,
                        "r": f"Moved to release {container_no}", "u": user.user_id})
            relocations.append(Relocation(container_no=no, from_slot=_slot(db, from_id), to_slot=_slot(db, to_id)))
        db.execute(text("INSERT INTO movements (stay_id, movement_type, from_location_id, to_location_id, moved_at, reason, moved_by) "
                        "VALUES (:s, 'Gate-out', :f, NULL, :now, :r, :u)"),
                   {"s": stay_id, "f": stay["current_location_id"], "now": datetime.now(),
                    "r": f"Released to truck {body.truck_number.strip()}", "u": user.user_id})
        db.execute(text("UPDATE appointments SET status = 'Completed' WHERE appointment_id = :a"), {"a": appt["appointment_id"]})
        db.commit()
    except IntegrityError as err:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"Could not save the release (someone else changed the yard): {err.orig}")
    return GateOutResult(container_no=container_no, stay_id=stay_id, stay_status="Released", gate_out_at=now,
                         truck_number=body.truck_number.strip(), driver_name=appt["driver_name"], invoice_no=inv["invoice_no"],
                         appointment_id=appt["appointment_id"], extra_moves=len(plan), relocations=relocations,
                         message=f"{container_no} released. {len(plan)} extra move(s) were needed.")
