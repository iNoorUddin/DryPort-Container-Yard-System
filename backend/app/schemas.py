"""Pydantic models: what each endpoint accepts and returns. /docs is built from these."""
from datetime import date, datetime, time
from decimal import Decimal
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class LocationInfo(BaseModel):
    location_id: int
    zone_name: str
    zone_type: str
    block_code: str
    stack_id: int
    stack_no: int
    tier_no: int


# ---------- container list ----------
class ContainerRow(BaseModel):
    stay_id: int
    container_no: str
    size_ft: int
    cargo_type: str
    stay_status: str
    customs_status: Optional[str]
    customer_name: str
    gate_in_at: datetime
    expected_pickup_date: Optional[date]
    gate_out_at: Optional[datetime]
    zone_name: Optional[str]
    block_code: Optional[str]
    stack_no: Optional[int]
    tier_no: Optional[int]


# ---------- gate-in and placement ----------
class GateInRequest(BaseModel):
    user_id: int
    container_no: str = Field(pattern=r"^[A-Z]{4}[0-9]{7}$")          # CNT-1
    size_ft: Literal[20, 40]                                           # CNT-2
    cargo_type: Literal["general", "hazardous", "refrigerated"]        # CNT-3
    hazard_class: Optional[str] = Field(default=None, max_length=10)
    required_temp_c: Optional[Decimal] = None
    loaded_weight_kg: Decimal = Field(gt=0)                            # CNT-4
    bill_of_lading_no: str
    transport_company_id: int
    driver_id: int
    truck_number: str = Field(min_length=1, max_length=20)
    expected_pickup_date: Optional[date] = None                        # GIN-3


class GateInResult(BaseModel):
    stay_id: int
    container_no: str
    stay_status: str
    customs_status: str
    leaving_date: date
    suggestion: Optional[LocationInfo]
    message: str


class PlaceRequest(BaseModel):
    user_id: int
    location_id: Optional[int] = None      # empty = accept the DSA suggestion
    reason: Optional[str] = Field(default=None, max_length=200)


class PlaceResult(BaseModel):
    stay_id: int
    container_no: str
    stay_status: str
    location: LocationInfo
    suggested_location_id: Optional[int]
    overridden: bool                        # PLC-5


# ---------- customs ----------
class CustomsRequest(BaseModel):
    user_id: int
    status: Literal["Pending", "Cleared", "On Hold"]                   # CUS-1
    clearance_date: Optional[date] = None
    clearance_ref_no: Optional[str] = Field(default=None, max_length=30)
    reason: Optional[str] = Field(default=None, max_length=200)


class CustomsEntry(BaseModel):
    model_config = ConfigDict(from_attributes=True)    # can be built from a database row
    status: str
    changed_at: datetime
    changed_by: int
    clearance_date: Optional[date]
    clearance_ref_no: Optional[str]
    reason: Optional[str]


class CustomsResult(BaseModel):
    stay_id: int
    container_no: str
    current_status: str
    history: list[CustomsEntry]


# ---------- appointments ----------
class AppointmentRequest(BaseModel):
    user_id: int
    stay_id: int
    slot_date: date
    start_time: time                        # for example "10:00"
    transport_company_id: int
    driver_id: int
    truck_number: str = Field(min_length=1, max_length=20)


class AppointmentResult(BaseModel):
    appointment_id: int
    stay_id: int
    container_no: str
    slot_date: date
    start_time: time
    end_time: time
    status: str
    trucks_booked: int
    max_trucks: int


# ---------- release check ----------
class CheckItem(BaseModel):
    rule: str
    ok: Optional[bool]                      # None = not checked
    detail: str


class ReleaseCheck(BaseModel):
    container_no: str
    stay_id: int
    stay_status: str
    can_release: bool
    extra_moves: int
    blockers: list[str]                     # container numbers above it, top first
    checks: list[CheckItem]