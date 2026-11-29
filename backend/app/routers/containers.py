"""GET /containers: one row per stay (visit), with filters."""
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import (Consignment, Container, Customer, CustomsRecord, Stay, YardBlock,
                        YardLocation, YardStack, YardZone)
from app.schemas import ContainerRow

router = APIRouter(tags=["containers"])


@router.get("/containers", response_model=list[ContainerRow])
def list_containers(
    status: Optional[Literal["Awaiting Location", "In Yard", "Released"]] = None,
    customs_status: Optional[Literal["Pending", "Cleared", "On Hold"]] = None,
    search: Optional[str] = Query(default=None, description="Part of a container number"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    # Newest customs row of each stay = its current customs status (CUS-4)
    latest_customs = (
        select(CustomsRecord.status)
        .where(CustomsRecord.stay_id == Stay.stay_id)
        .order_by(CustomsRecord.changed_at.desc(), CustomsRecord.customs_record_id.desc())
        .limit(1)
        .scalar_subquery())

    query = (
        select(
            Stay.stay_id, Container.container_no, Container.size_ft, Stay.cargo_type, Stay.stay_status,
            latest_customs.label("customs_status"), Customer.name.label("customer_name"),
            Stay.gate_in_at, Stay.expected_pickup_date, Stay.gate_out_at,
            YardZone.name.label("zone_name"), YardBlock.block_code, YardStack.stack_no, YardLocation.tier_no)
        .select_from(Stay)
        .join(Container, Container.container_id == Stay.container_id)
        .join(Consignment, Consignment.consignment_id == Stay.consignment_id)
        .join(Customer, Customer.customer_id == Consignment.customer_id)
        # outer joins: containers without a location yet (or already released) are still listed
        .outerjoin(YardLocation, YardLocation.location_id == Stay.current_location_id)
        .outerjoin(YardStack, YardStack.stack_id == YardLocation.stack_id)
        .outerjoin(YardBlock, YardBlock.block_id == YardStack.block_id)
        .outerjoin(YardZone, YardZone.zone_id == YardBlock.zone_id))

    if status:
        query = query.where(Stay.stay_status == status)
    if customs_status:
        query = query.where(latest_customs == customs_status)
    if search:
        query = query.where(Container.container_no.ilike(f"%{search.strip()}%"))

    query = query.order_by(Stay.gate_in_at.desc(), Stay.stay_id.desc()).limit(limit).offset(offset)
    return [ContainerRow(**row._mapping) for row in db.execute(query)]