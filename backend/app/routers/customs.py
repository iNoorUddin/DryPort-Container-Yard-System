"""POST /stays/{stay_id}/customs: add a new customs status row (history is never overwritten)."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Container, CustomsRecord, Stay
from app.schemas import CustomsEntry, CustomsRequest, CustomsResult
from app.services.common import latest_customs, require_role

router = APIRouter(tags=["customs"])


@router.post("/stays/{stay_id}/customs", response_model=CustomsResult, status_code=201)
def update_customs(stay_id: int, body: CustomsRequest, db: Session = Depends(get_db)):
    user = require_role(db, body.user_id, {"documentation_clerk"})                # CUS-2

    stay = db.scalar(select(Stay).where(Stay.stay_id == stay_id).with_for_update())   # lock: one change at a time
    if stay is None:
        raise HTTPException(status_code=404, detail="Stay not found")
    if stay.stay_status == "Released":                                            # OUT-5: closed stay
        raise HTTPException(status_code=409, detail="This stay is closed; records can only be viewed (OUT-5)")

    current = latest_customs(db, stay_id)
    reason = (body.reason or "").strip() or None
    clearance_date = None
    clearance_ref = None

    if body.status == "Cleared":
        ref = (body.clearance_ref_no or "").strip()
        if body.clearance_date is None or not ref:                                # CUS-3
            raise HTTPException(status_code=422, detail="Cleared needs clearance_date and clearance_ref_no (CUS-3)")
        if body.clearance_date < stay.gate_in_at.date():                          # CUS-7
            raise HTTPException(status_code=422, detail="Clearance date cannot be before the gate-in date (CUS-7)")
        clearance_date, clearance_ref = body.clearance_date, ref

    if body.status == "On Hold" and current is not None and current.status == "Cleared" and reason is None:
        raise HTTPException(status_code=422, detail="Changing Cleared back to On Hold needs a reason (CUS-5)")

    try:
        # CUS-4: always INSERT a new row. Old rows are never touched (a database trigger also blocks UPDATE).
        db.add(CustomsRecord(stay_id=stay_id, status=body.status, changed_by=user.user_id,
                             clearance_date=clearance_date, clearance_ref_no=clearance_ref, reason=reason))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="This clearance reference number is already used (DAT-2)")

    history = db.scalars(select(CustomsRecord).where(CustomsRecord.stay_id == stay_id)
                         .order_by(CustomsRecord.changed_at, CustomsRecord.customs_record_id)).all()
    container = db.get(Container, stay.container_id)
    return CustomsResult(stay_id=stay_id, container_no=container.container_no,
                         current_status=history[-1].status,
                         history=[CustomsEntry.model_validate(h) for h in history])