"""GET /lookups: transport companies with their drivers, and the bill-of-lading numbers that already exist.
The Gate-In and Appointments screens fill their dropdowns from this, so rows added in the database appear on their own."""
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import get_db

router = APIRouter(tags=["lookups"])


class DriverItem(BaseModel):
    driver_id: int
    full_name: str


class TransportItem(BaseModel):
    transport_company_id: int
    name: str
    drivers: list[DriverItem]


class ConsignmentItem(BaseModel):
    bill_of_lading_no: str
    customer_name: str
    vessel_name: str
    voyage_no: str


class Lookups(BaseModel):
    transport_companies: list[TransportItem]
    consignments: list[ConsignmentItem]


@router.get("/lookups", response_model=Lookups)
def get_lookups(db: Session = Depends(get_db)):
    companies = db.execute(text(
        "SELECT transport_company_id, name FROM transport_companies WHERE is_active = TRUE ORDER BY name")).mappings().all()
    drivers = db.execute(text(
        "SELECT driver_id, transport_company_id, full_name FROM drivers WHERE is_active = TRUE ORDER BY full_name")).mappings().all()
    consignments = db.execute(text(
        "SELECT cg.bill_of_lading_no, cu.name AS customer_name, cg.vessel_name, cg.voyage_no "
        "FROM consignments cg JOIN customers cu ON cu.customer_id = cg.customer_id "
        "WHERE cu.is_active = TRUE ORDER BY cg.consignment_id DESC")).mappings().all()
    return Lookups(
        transport_companies=[
            TransportItem(transport_company_id=c["transport_company_id"], name=c["name"],
                          drivers=[DriverItem(driver_id=d["driver_id"], full_name=d["full_name"])
                                   for d in drivers if d["transport_company_id"] == c["transport_company_id"]])
            for c in companies],
        consignments=[ConsignmentItem(**c) for c in consignments])
