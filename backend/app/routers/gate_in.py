"""POST /gate-in (Gate Officer) and POST /stays/{stay_id}/place (Yard Supervisor)."""
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.dsa.models import Container as DsaContainer
from app.dsa.models import compute_leaving_date
from app.dsa.placement import suggest_location
from app.models import (Consignment, Container, CustomsRecord, Driver, Movement, Stay,
                        TransportCompany, YardLocation, YardStack)
from app.schemas import GateInRequest, GateInResult, PlaceRequest, PlaceResult
from app.services.common import get_max_weights, get_setting_int, require_role
from app.services.yard_loader import describe_location, load_yard, location_id_for

router = APIRouter(tags=["gate-in and placement"])


@router.post("/gate-in", response_model=GateInResult, status_code=201)
def gate_in(body: GateInRequest, db: Session = Depends(get_db)):
    user = require_role(db, body.user_id, {"gate_officer"})                       # USR-3

    # ---- data checks (DAT-5) ----
    if body.cargo_type == "hazardous" and not body.hazard_class:                  # CNT-3
        raise HTTPException(status_code=422, detail="Hazardous containers need a hazard_class (CNT-3)")
    if body.cargo_type == "refrigerated" and body.required_temp_c is None:        # CNT-3
        raise HTTPException(status_code=422, detail="Refrigerated containers need required_temp_c (CNT-3)")
    now = datetime.now()
    if body.expected_pickup_date is not None and body.expected_pickup_date < now.date():
        raise HTTPException(status_code=422, detail="expected_pickup_date cannot be in the past (DAT-5)")

    consignment = db.scalar(select(Consignment).where(Consignment.bill_of_lading_no == body.bill_of_lading_no))
    if consignment is None:
        raise HTTPException(status_code=404, detail="Bill of lading not found")
    if db.get(TransportCompany, body.transport_company_id) is None:
        raise HTTPException(status_code=404, detail="Transport company not found")
    driver = db.get(Driver, body.driver_id)
    if driver is None or driver.transport_company_id != body.transport_company_id:
        raise HTTPException(status_code=400, detail="Driver not found or not working for this transport company")

    container = db.scalar(select(Container).where(Container.container_no == body.container_no))
    if container is not None:
        if container.size_ft != body.size_ft:
            raise HTTPException(status_code=400, detail="This container number is already registered with a different size")
        open_stay = db.scalar(select(Stay.stay_id).where(
            Stay.container_id == container.container_id, Stay.stay_status != "Released"))
        if open_stay is not None:                                                 # GIN-2, CNT-5
            raise HTTPException(status_code=409, detail="This container is already in the yard (GIN-2, CNT-5)")

    # ---- DSA: suggest a location (nothing is saved yet) ----
    free_days = get_setting_int(db, "free_days")                                  # CHG-1
    leaving = compute_leaving_date(now.date(), free_days, None, body.expected_pickup_date)   # PLC-1
    dsa_container = DsaContainer(body.container_no, body.size_ft, body.cargo_type,
                                 float(body.loaded_weight_kg), leaving)
    snapshot = load_yard(db)
    try:
        suggested = suggest_location(snapshot.yard, dsa_container, get_max_weights(db))   # CNT-4, PLC-2 to PLC-4
    except ValueError as err:                                                     # overweight
        raise HTTPException(status_code=422, detail=str(err))

    # ---- save everything in ONE transaction (DAT-6) ----
    try:
        if container is None:
            container = Container(container_no=body.container_no, size_ft=body.size_ft)
            db.add(container)
            db.flush()                                                            # gives container_id
        stay = Stay(
            container_id=container.container_id, consignment_id=consignment.consignment_id,
            cargo_type=body.cargo_type,
            hazard_class=body.hazard_class if body.cargo_type == "hazardous" else None,
            required_temp_c=body.required_temp_c if body.cargo_type == "refrigerated" else None,
            loaded_weight_kg=body.loaded_weight_kg, gate_in_at=now,
            transport_company_id=body.transport_company_id, driver_id=body.driver_id,
            truck_number=body.truck_number, gate_in_by=user.user_id,
            expected_pickup_date=body.expected_pickup_date,
            free_days=free_days,                                                  # CHG-1: snapshot
            stay_status="Awaiting Location")                                      # GIN-4
        db.add(stay)
        db.flush()
        stay_id = stay.stay_id
        db.add(CustomsRecord(stay_id=stay_id, status="Pending", changed_at=now,
                             changed_by=user.user_id))                            # CUS-1, GIN-4
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Could not save: this container may have just been gated in (GIN-2)")

    suggestion = None
    message = "Saved as 'Awaiting Location', but no valid stack exists for this container right now."
    if suggested is not None:
        suggestion = describe_location(db, location_id_for(snapshot, suggested))
        message = (f"Saved as 'Awaiting Location'. The Yard Supervisor confirms the place with "
                   f"POST /stays/{stay_id}/place")
    return GateInResult(stay_id=stay_id, container_no=body.container_no, stay_status="Awaiting Location",
                        customs_status="Pending", leaving_date=leaving, suggestion=suggestion, message=message)


@router.post("/stays/{stay_id}/place", response_model=PlaceResult)
def place_stay(stay_id: int, body: PlaceRequest, db: Session = Depends(get_db)):
    user = require_role(db, body.user_id, {"yard_supervisor"})                    # USR-3

    # Row locks (YRD-9): lock this stay, then all stack rows. A second supervisor must
    # wait until we commit, then sees the new yard. The yard is small, so this is fine.
    stay = db.scalar(select(Stay).where(Stay.stay_id == stay_id).with_for_update())
    if stay is None:
        raise HTTPException(status_code=404, detail="Stay not found")
    if stay.stay_status != "Awaiting Location":
        raise HTTPException(status_code=409, detail=f"Stay is '{stay.stay_status}'; only 'Awaiting Location' can be placed")
    db.execute(select(YardStack.stack_id).with_for_update())

    container = db.get(Container, stay.container_id)
    dsa_container = DsaContainer(
        container.container_no, container.size_ft, stay.cargo_type, float(stay.loaded_weight_kg),
        compute_leaving_date(stay.gate_in_at.date(), stay.free_days, None, stay.expected_pickup_date))
    snapshot = load_yard(db)                         # fresh yard, now that we hold the locks
    try:
        suggested = suggest_location(snapshot.yard, dsa_container, get_max_weights(db))
    except ValueError as err:
        raise HTTPException(status_code=422, detail=str(err))
    suggested_id = location_id_for(snapshot, suggested) if suggested is not None else None

    if body.location_id is None:                     # accept the suggestion
        if suggested_id is None:
            raise HTTPException(status_code=409, detail="No valid location exists for this container")
        chosen_id = suggested_id
    else:                                            # supervisor chose another place (PLC-5)
        location = db.get(YardLocation, body.location_id)
        if location is None:
            raise HTTPException(status_code=404, detail="Location not found")
        stack = snapshot.yard.stacks[location.stack_id]
        if location.tier_no != stack.height() + 1:                                # YRD-5
            raise HTTPException(status_code=409,
                                detail=f"YRD-5: the next free tier in this stack is {stack.height() + 1}")
        if not stack.can_accept(dsa_container):                                   # YRD-3, YRD-7, YRD-8
            raise HTTPException(status_code=409,
                                detail="This stack cannot take the container (height, size, zone or weight rule)")
        chosen_id = location.location_id

    try:
        db.add(Movement(stay_id=stay_id, movement_type="Placement", from_location_id=None,
                        to_location_id=chosen_id, suggested_location_id=suggested_id,
                        reason=body.reason, moved_by=user.user_id))               # MOV-1, PLC-5
        stay.current_location_id = chosen_id                                      # MOV-4
        stay.stay_status = "In Yard"
        db.commit()                                                               # DAT-6
    except IntegrityError:                                                        # YRD-4: DB safety net
        db.rollback()
        raise HTTPException(status_code=409, detail="That location was just taken by someone else (YRD-4, YRD-9)")

    return PlaceResult(stay_id=stay_id, container_no=container.container_no, stay_status="In Yard",
                       location=describe_location(db, chosen_id), suggested_location_id=suggested_id,
                       overridden=(suggested_id != chosen_id))