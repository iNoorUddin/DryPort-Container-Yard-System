"""SQLAlchemy models. Names and columns match database/schema.sql exactly.
Tables are created by schema.sql, NOT by SQLAlchemy (never call create_all).
CHECK rules, partial unique indexes and triggers live only in schema.sql."""
from datetime import date, datetime, time
from decimal import Decimal
from typing import Optional

from sqlalchemy import (CHAR, Boolean, Date, DateTime, ForeignKey, Integer, Numeric,
                        String, Time, UniqueConstraint, func, text)
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


# 1
class User(Base):
    __tablename__ = "users"
    user_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    login_name: Mapped[str] = mapped_column(String(50), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    full_name: Mapped[str] = mapped_column(String(100))
    role: Mapped[str] = mapped_column(String(30))
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


# 2
class Setting(Base):
    __tablename__ = "settings"
    setting_key: Mapped[str] = mapped_column(String(50), primary_key=True)
    setting_value: Mapped[str] = mapped_column(String(100))
    description: Mapped[Optional[str]] = mapped_column(String(200))
    updated_by: Mapped[Optional[int]] = mapped_column(ForeignKey("users.user_id", ondelete="SET NULL"))
    updated_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


# 3
class Customer(Base):
    __tablename__ = "customers"
    customer_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    customer_code: Mapped[str] = mapped_column(String(20), unique=True)
    name: Mapped[str] = mapped_column(String(100))
    customer_type: Mapped[str] = mapped_column(String(20))
    phone: Mapped[str] = mapped_column(String(20))
    email: Mapped[Optional[str]] = mapped_column(String(100))
    address: Mapped[Optional[str]] = mapped_column(String(200))
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


# 4
class Consignment(Base):
    __tablename__ = "consignments"
    consignment_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    bill_of_lading_no: Mapped[str] = mapped_column(String(30), unique=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("customers.customer_id", ondelete="RESTRICT"))
    vessel_name: Mapped[str] = mapped_column(String(100))
    voyage_no: Mapped[str] = mapped_column(String(30))
    vessel_arrival_date: Mapped[Optional[date]] = mapped_column(Date)


# 5
class Container(Base):
    __tablename__ = "containers"
    container_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    container_no: Mapped[str] = mapped_column(CHAR(11), unique=True)
    size_ft: Mapped[int] = mapped_column(Integer)


# 6
class TransportCompany(Base):
    __tablename__ = "transport_companies"
    transport_company_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(100), unique=True)
    phone: Mapped[Optional[str]] = mapped_column(String(20))
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


# 7
class Driver(Base):
    __tablename__ = "drivers"
    driver_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    transport_company_id: Mapped[int] = mapped_column(
        ForeignKey("transport_companies.transport_company_id", ondelete="RESTRICT"))
    full_name: Mapped[str] = mapped_column(String(100))
    phone: Mapped[Optional[str]] = mapped_column(String(20))
    license_no: Mapped[Optional[str]] = mapped_column(String(30))
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


# 8
class YardZone(Base):
    __tablename__ = "yard_zones"
    zone_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    zone_type: Mapped[str] = mapped_column(String(20))
    name: Mapped[str] = mapped_column(String(50), unique=True)


# 9
class YardBlock(Base):
    __tablename__ = "yard_blocks"
    __table_args__ = (UniqueConstraint("zone_id", "block_code", name="uq_yard_blocks_zone_code"),)
    block_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    zone_id: Mapped[int] = mapped_column(ForeignKey("yard_zones.zone_id", ondelete="CASCADE"))
    block_code: Mapped[str] = mapped_column(String(10))


# 10
class YardStack(Base):
    __tablename__ = "yard_stacks"
    __table_args__ = (UniqueConstraint("block_id", "stack_no", name="uq_yard_stacks_block_no"),)
    stack_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    block_id: Mapped[int] = mapped_column(ForeignKey("yard_blocks.block_id", ondelete="CASCADE"))
    stack_no: Mapped[int] = mapped_column(Integer)
    container_size_ft: Mapped[int] = mapped_column(Integer)
    max_height: Mapped[int] = mapped_column(Integer, server_default=text("4"))


# 11
class YardLocation(Base):
    __tablename__ = "yard_locations"
    __table_args__ = (UniqueConstraint("stack_id", "tier_no", name="uq_yard_locations_stack_tier"),)
    location_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    stack_id: Mapped[int] = mapped_column(ForeignKey("yard_stacks.stack_id", ondelete="CASCADE"))
    tier_no: Mapped[int] = mapped_column(Integer)


# 12
class Stay(Base):
    __tablename__ = "stays"
    stay_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    container_id: Mapped[int] = mapped_column(ForeignKey("containers.container_id", ondelete="RESTRICT"))
    consignment_id: Mapped[int] = mapped_column(ForeignKey("consignments.consignment_id", ondelete="RESTRICT"))
    cargo_type: Mapped[str] = mapped_column(String(20))
    hazard_class: Mapped[Optional[str]] = mapped_column(String(10))
    required_temp_c: Mapped[Optional[Decimal]] = mapped_column(Numeric(5, 1))
    loaded_weight_kg: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    gate_in_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    transport_company_id: Mapped[int] = mapped_column(
        ForeignKey("transport_companies.transport_company_id", ondelete="RESTRICT"))
    driver_id: Mapped[int] = mapped_column(ForeignKey("drivers.driver_id", ondelete="RESTRICT"))
    truck_number: Mapped[str] = mapped_column(String(20))
    gate_in_by: Mapped[int] = mapped_column(ForeignKey("users.user_id", ondelete="RESTRICT"))
    expected_pickup_date: Mapped[Optional[date]] = mapped_column(Date)
    free_days: Mapped[int] = mapped_column(Integer)
    stay_status: Mapped[str] = mapped_column(String(20), server_default=text("'Awaiting Location'"))
    current_location_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("yard_locations.location_id", ondelete="RESTRICT"), unique=True)
    gate_out_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    out_truck_number: Mapped[Optional[str]] = mapped_column(String(20))
    out_driver_id: Mapped[Optional[int]] = mapped_column(ForeignKey("drivers.driver_id", ondelete="RESTRICT"))
    gate_out_by: Mapped[Optional[int]] = mapped_column(ForeignKey("users.user_id", ondelete="RESTRICT"))


# 13
class CustomsRecord(Base):
    __tablename__ = "customs_records"
    customs_record_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    stay_id: Mapped[int] = mapped_column(ForeignKey("stays.stay_id", ondelete="RESTRICT"))
    status: Mapped[str] = mapped_column(String(20))
    changed_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    changed_by: Mapped[int] = mapped_column(ForeignKey("users.user_id", ondelete="RESTRICT"))
    clearance_date: Mapped[Optional[date]] = mapped_column(Date)
    clearance_ref_no: Mapped[Optional[str]] = mapped_column(String(30), unique=True)
    reason: Mapped[Optional[str]] = mapped_column(String(200))


# 14
class Movement(Base):
    __tablename__ = "movements"
    movement_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    stay_id: Mapped[int] = mapped_column(ForeignKey("stays.stay_id", ondelete="RESTRICT"))
    movement_type: Mapped[str] = mapped_column(String(20))
    from_location_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("yard_locations.location_id", ondelete="RESTRICT"))
    to_location_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("yard_locations.location_id", ondelete="RESTRICT"))
    suggested_location_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("yard_locations.location_id", ondelete="RESTRICT"))
    caused_by_stay_id: Mapped[Optional[int]] = mapped_column(ForeignKey("stays.stay_id", ondelete="RESTRICT"))
    moved_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    reason: Mapped[Optional[str]] = mapped_column(String(200))
    moved_by: Mapped[int] = mapped_column(ForeignKey("users.user_id", ondelete="RESTRICT"))


# 15
class TimeSlot(Base):
    __tablename__ = "time_slots"
    __table_args__ = (UniqueConstraint("slot_date", "start_time", name="uq_time_slots_date_start"),)
    time_slot_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    slot_date: Mapped[date] = mapped_column(Date)
    start_time: Mapped[time] = mapped_column(Time)
    end_time: Mapped[time] = mapped_column(Time)
    max_trucks: Mapped[int] = mapped_column(Integer)


# 16
class Appointment(Base):
    __tablename__ = "appointments"
    appointment_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    stay_id: Mapped[int] = mapped_column(ForeignKey("stays.stay_id", ondelete="RESTRICT"))
    time_slot_id: Mapped[int] = mapped_column(ForeignKey("time_slots.time_slot_id", ondelete="RESTRICT"))
    transport_company_id: Mapped[int] = mapped_column(
        ForeignKey("transport_companies.transport_company_id", ondelete="RESTRICT"))
    driver_id: Mapped[int] = mapped_column(ForeignKey("drivers.driver_id", ondelete="RESTRICT"))
    truck_number: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(20), server_default=text("'Booked'"))
    booked_by: Mapped[int] = mapped_column(ForeignKey("users.user_id", ondelete="RESTRICT"))
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    cancelled_at: Mapped[Optional[datetime]] = mapped_column(DateTime)


# 17
class Tariff(Base):
    __tablename__ = "tariffs"
    __table_args__ = (UniqueConstraint("container_size_ft", "cargo_type", "effective_from",
                                       name="uq_tariffs_size_cargo_date"),)
    tariff_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    container_size_ft: Mapped[int] = mapped_column(Integer)
    cargo_type: Mapped[str] = mapped_column(String(20))
    daily_rate: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    effective_from: Mapped[date] = mapped_column(Date)


# 18
class Invoice(Base):
    __tablename__ = "invoices"
    invoice_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    invoice_no: Mapped[str] = mapped_column(String(30), unique=True)
    stay_id: Mapped[int] = mapped_column(ForeignKey("stays.stay_id", ondelete="RESTRICT"))
    tariff_id: Mapped[int] = mapped_column(ForeignKey("tariffs.tariff_id", ondelete="RESTRICT"))
    invoice_date: Mapped[date] = mapped_column(Date)
    chargeable_days: Mapped[int] = mapped_column(Integer)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    status: Mapped[str] = mapped_column(String(20), server_default=text("'Unpaid'"))
    created_by: Mapped[int] = mapped_column(ForeignKey("users.user_id", ondelete="RESTRICT"))


# 19
class Payment(Base):
    __tablename__ = "payments"
    payment_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    invoice_id: Mapped[int] = mapped_column(ForeignKey("invoices.invoice_id", ondelete="RESTRICT"))
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    method: Mapped[str] = mapped_column(String(20))
    payment_date: Mapped[date] = mapped_column(Date)
    reference_no: Mapped[Optional[str]] = mapped_column(String(50))
    received_by: Mapped[int] = mapped_column(ForeignKey("users.user_id", ondelete="RESTRICT"))