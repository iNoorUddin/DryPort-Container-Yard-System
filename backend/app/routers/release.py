"""GET /containers/{container_no}/release-check: can this container leave now? (OUT-1)"""
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Appointment, Container, Invoice, Stay, TimeSlot
from app.schemas import CheckItem, ReleaseCheck
from app.services.common import latest_customs
from app.services.yard_loader import ACTIVE_APPOINTMENT, load_yard

router = APIRouter(tags=["release"])


@router.get("/containers/{container_no}/release-check", response_model=ReleaseCheck)
def release_check(
    container_no: str,
    truck_number: Optional[str] = Query(default=None, description="Truck at the gate (optional)"),
    db: Session = Depends(get_db),
):
    container_no = container_no.strip().upper()
    container = db.scalar(select(Container).where(Container.container_no == container_no))
    if container is None:
        raise HTTPException(status_code=404, detail="Container not found")
    stay = db.scalar(select(Stay).where(Stay.container_id == container.container_id,
                                        Stay.stay_status != "Released"))
    if stay is None:
        raise HTTPException(status_code=404, detail="This container has no open stay (never entered, or already released)")

    checks = []

    # 1. status In Yard (OUT-1)
    checks.append(CheckItem(rule="OUT-1 status", ok=stay.stay_status == "In Yard",
                            detail=f"Stay status is '{stay.stay_status}'"))

    # 2. customs Cleared (CUS-6, OUT-1)
    customs = latest_customs(db, stay.stay_id)
    customs_status = customs.status if customs else "Pending"
    checks.append(CheckItem(rule="CUS-6 customs", ok=customs_status == "Cleared",
                            detail=f"Customs status is '{customs_status}'"))

    # 3. active appointment for TODAY (OUT-1)
    row = db.execute(
        select(Appointment, TimeSlot).select_from(Appointment)
        .join(TimeSlot, TimeSlot.time_slot_id == Appointment.time_slot_id)
        .where(Appointment.stay_id == stay.stay_id, Appointment.status.in_(ACTIVE_APPOINTMENT))).first()
    appt, slot = (row[0], row[1]) if row else (None, None)
    if appt is None:
        checks.append(CheckItem(rule="OUT-1 appointment", ok=False, detail="No active appointment"))
    elif slot.slot_date != date.today():
        checks.append(CheckItem(rule="OUT-1 appointment", ok=False,
                                detail=f"Appointment is on {slot.slot_date}, not today"))
    else:
        checks.append(CheckItem(rule="OUT-1 appointment", ok=True,
                                detail=f"Appointment today {slot.start_time:%H:%M} to {slot.end_time:%H:%M}"))

    # 4. truck matches the appointment (OUT-1)
    if truck_number is None:
        checks.append(CheckItem(rule="OUT-1 truck", ok=None, detail="Not checked: add ?truck_number=..."))
    elif appt is None:
        checks.append(CheckItem(rule="OUT-1 truck", ok=False, detail="No appointment to compare with"))
    else:
        same = truck_number.strip().upper() == appt.truck_number.strip().upper()
        checks.append(CheckItem(rule="OUT-1 truck", ok=same,
                                detail=f"Appointment truck is {appt.truck_number}"))

    # 5. invoice Paid (OUT-1, BIL-2)
    invoice = db.scalar(select(Invoice).where(Invoice.stay_id == stay.stay_id, Invoice.status != "Cancelled"))
    if invoice is None:
        checks.append(CheckItem(rule="OUT-1 invoice", ok=False,
                                detail="No invoice yet (the Billing Clerk creates it on release day, BIL-1)"))
    else:
        checks.append(CheckItem(rule="OUT-1 invoice", ok=invoice.status == "Paid",
                                detail=f"Invoice {invoice.invoice_no} is {invoice.status} (amount {invoice.amount})"))

    # 6. reachable: nothing above it (YRD-6, OUT-2, PLC-7)
    extra_moves, blockers = 0, []
    if stay.stay_status == "In Yard":
        snapshot = load_yard(db)
        extra_moves = snapshot.yard.extra_moves(container_no)
        blockers = [c.container_no for c in snapshot.yard.blockers(container_no)]
        checks.append(CheckItem(
            rule="YRD-6 reachable", ok=True,          # the gate-out relocates the blockers itself (OUT-2, PLC-7)
            detail="Container is on top of its stack" if extra_moves == 0
            else f"{extra_moves} container(s) above it will be relocated automatically at gate-out (OUT-2)"))
    else:
        checks.append(CheckItem(rule="YRD-6 reachable", ok=False, detail="Container has no yard location yet"))

    return ReleaseCheck(container_no=container_no, stay_id=stay.stay_id, stay_status=stay.stay_status,
                        can_release=all(c.ok is True for c in checks),
                        extra_moves=extra_moves, blockers=blockers, checks=checks)