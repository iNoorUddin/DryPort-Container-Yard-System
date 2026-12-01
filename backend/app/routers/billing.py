"""Storage charges, invoices and payments (CHG-1 to CHG-4, BIL-1 to BIL-7). Billing Clerk only for changes.

Stay days = calendar days from gate-in date to today, counting the gate-in day as day 1 (CHG-2).
Chargeable days = stay days minus the free days that were copied at gate-in, never below zero.
Daily rate = the tariff valid today for the container size and cargo type (CHG-3)."""
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.services.common import require_role
from app.services.helpers import dec, for_update, to_date, to_dt

router = APIRouter(tags=["billing"])


class ChargeRow(BaseModel):
    stay_id: int
    container_no: str
    customer_name: str
    size_ft: int
    cargo_type: str
    gate_in_date: date
    stay_days: int
    free_days: int
    chargeable_days: int
    daily_rate: float | None
    amount: float | None
    invoice_id: int | None
    invoice_no: str | None
    invoice_status: str | None


class InvoiceRow(BaseModel):
    invoice_id: int
    invoice_no: str
    stay_id: int
    container_no: str
    customer_name: str
    invoice_date: date
    chargeable_days: int
    amount: float
    paid_amount: float
    remaining: float
    status: str


class InvoiceCreateRequest(BaseModel):
    user_id: int


class InvoiceCancelRequest(BaseModel):
    user_id: int


class PaymentRequest(BaseModel):
    user_id: int
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    method: Literal["cash", "bank_transfer", "cheque"]                              # BIL-4
    payment_date: date | None = None
    reference_no: str | None = Field(default=None, max_length=50)


def _tariff(db: Session, size_ft: int, cargo: str, on_date: date):
    return db.execute(text(
        "SELECT tariff_id, daily_rate FROM tariffs WHERE container_size_ft = :s AND cargo_type = :c "
        "AND effective_from <= :d ORDER BY effective_from DESC LIMIT 1"),
        {"s": size_ft, "c": cargo, "d": on_date}).mappings().first()


def _compute(db: Session, stay, today: date) -> dict:
    gate_in = to_date(to_dt(stay["gate_in_at"]))
    stay_days = (today - gate_in).days + 1                                          # CHG-2
    chargeable = max(stay_days - stay["free_days"], 0)
    tariff = _tariff(db, stay["size_ft"], stay["cargo_type"], today)
    rate = dec(tariff["daily_rate"]) if tariff else None
    return {"gate_in_date": gate_in, "stay_days": stay_days, "chargeable_days": chargeable,
            "tariff_id": tariff["tariff_id"] if tariff else None, "rate": rate,
            "amount": (rate * chargeable) if rate is not None else None}              # CHG-4


_INVOICE_SELECT = """
SELECT i.invoice_id, i.invoice_no, i.stay_id, c.container_no, cu.name AS customer_name, i.invoice_date,
       i.chargeable_days, i.amount, i.status,
       COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.invoice_id = i.invoice_id), 0) AS paid_amount
FROM invoices i
JOIN stays s ON s.stay_id = i.stay_id
JOIN containers c ON c.container_id = s.container_id
JOIN consignments cg ON cg.consignment_id = s.consignment_id
JOIN customers cu ON cu.customer_id = cg.customer_id
"""


def _invoice_row(r) -> InvoiceRow:
    amount, paid = dec(r["amount"]), dec(r["paid_amount"])
    return InvoiceRow(invoice_id=r["invoice_id"], invoice_no=r["invoice_no"], stay_id=r["stay_id"],
                      container_no=r["container_no"], customer_name=r["customer_name"],
                      invoice_date=to_date(r["invoice_date"]), chargeable_days=r["chargeable_days"],
                      amount=float(amount), paid_amount=float(paid), remaining=float(amount - paid), status=r["status"])


def _get_invoice(db: Session, invoice_id: int) -> InvoiceRow:
    row = db.execute(text(_INVOICE_SELECT + " WHERE i.invoice_id = :id"), {"id": invoice_id}).mappings().first()
    if row is None:
        raise HTTPException(status_code=404, detail="Invoice not found")
    return _invoice_row(row)


@router.get("/charges", response_model=list[ChargeRow])
def list_charges(db: Session = Depends(get_db)):
    """Storage charge so far for every container that is In Yard (as if it left today), with its invoice, if any."""
    today = datetime.now().date()
    stays = db.execute(text(
        "SELECT s.stay_id, c.container_no, c.size_ft, s.cargo_type, s.gate_in_at, s.free_days, cu.name AS customer_name "
        "FROM stays s JOIN containers c ON c.container_id = s.container_id "
        "JOIN consignments cg ON cg.consignment_id = s.consignment_id JOIN customers cu ON cu.customer_id = cg.customer_id "
        "WHERE s.stay_status = 'In Yard' ORDER BY s.gate_in_at")).mappings().all()
    out = []
    for s in stays:
        ch = _compute(db, s, today)
        inv = db.execute(text("SELECT invoice_id, invoice_no, status FROM invoices WHERE stay_id = :i AND status <> 'Cancelled'"),
                         {"i": s["stay_id"]}).mappings().first()
        out.append(ChargeRow(
            stay_id=s["stay_id"], container_no=s["container_no"], customer_name=s["customer_name"], size_ft=s["size_ft"],
            cargo_type=s["cargo_type"], gate_in_date=ch["gate_in_date"], stay_days=ch["stay_days"], free_days=s["free_days"],
            chargeable_days=ch["chargeable_days"], daily_rate=float(ch["rate"]) if ch["rate"] is not None else None,
            amount=float(ch["amount"]) if ch["amount"] is not None else None,
            invoice_id=inv["invoice_id"] if inv else None, invoice_no=inv["invoice_no"] if inv else None,
            invoice_status=inv["status"] if inv else None))
    return out


@router.get("/invoices", response_model=list[InvoiceRow])
def list_invoices(status: str | None = None, db: Session = Depends(get_db)):
    sql = _INVOICE_SELECT + (" WHERE i.status = :st" if status else "") + " ORDER BY i.invoice_id DESC"
    return [_invoice_row(r) for r in db.execute(text(sql), {"st": status}).mappings().all()]


@router.post("/stays/{stay_id}/invoice", response_model=InvoiceRow, status_code=201)
def create_invoice(stay_id: int, body: InvoiceCreateRequest, db: Session = Depends(get_db)):
    user = require_role(db, body.user_id, {"billing_clerk"})                        # USR-3
    stay = db.execute(text(
        "SELECT s.stay_id, s.stay_status, s.cargo_type, s.gate_in_at, s.free_days, c.size_ft FROM stays s "
        "JOIN containers c ON c.container_id = s.container_id WHERE s.stay_id = :i" + for_update(db)),
        {"i": stay_id}).mappings().first()
    if stay is None:
        raise HTTPException(status_code=404, detail="Stay not found")
    if stay["stay_status"] != "In Yard":
        raise HTTPException(status_code=409, detail=f"Only a container that is In Yard can be invoiced (this one is '{stay['stay_status']}')")
    if db.execute(text("SELECT 1 FROM invoices WHERE stay_id = :i AND status <> 'Cancelled'"), {"i": stay_id}).first():
        raise HTTPException(status_code=409, detail="This stay already has an active invoice. Cancel it first (BIL-2)")
    today = datetime.now().date()
    ch = _compute(db, stay, today)
    if ch["tariff_id"] is None:
        raise HTTPException(status_code=409, detail="No tariff found for this container size and cargo type (CHG-3)")
    prefix = f"INV-{today:%y%m}-"
    used = db.execute(text("SELECT invoice_no FROM invoices WHERE invoice_no LIKE :p"), {"p": prefix + "%"}).scalars().all()
    number = max([int(x[len(prefix):]) for x in used if x[len(prefix):].isdigit()] or [0]) + 1
    status = "Paid" if ch["amount"] == 0 else "Unpaid"                              # BIL-3
    try:
        new_id = db.execute(text(
            "INSERT INTO invoices (invoice_no, stay_id, tariff_id, invoice_date, chargeable_days, amount, status, created_by) "
            "VALUES (:no, :stay, :tariff, :d, :days, :amt, :st, :u) RETURNING invoice_id"),
            {"no": f"{prefix}{number:04d}", "stay": stay_id, "tariff": ch["tariff_id"], "d": today,
             "days": ch["chargeable_days"], "amt": ch["amount"], "st": status, "u": user.user_id}).scalar()
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Could not save the invoice. Try again (BIL-2)")
    return _get_invoice(db, new_id)


@router.post("/invoices/{invoice_id}/payments", response_model=InvoiceRow, status_code=201)
def add_payment(invoice_id: int, body: PaymentRequest, db: Session = Depends(get_db)):
    user = require_role(db, body.user_id, {"billing_clerk"})
    inv = db.execute(text("SELECT invoice_id, amount, status FROM invoices WHERE invoice_id = :i" + for_update(db)),
                     {"i": invoice_id}).mappings().first()
    if inv is None:
        raise HTTPException(status_code=404, detail="Invoice not found")
    if inv["status"] != "Unpaid":
        raise HTTPException(status_code=409, detail=f"Only an 'Unpaid' invoice can receive a payment (this one is '{inv['status']}')")
    paid = dec(db.execute(text("SELECT COALESCE(SUM(amount), 0) FROM payments WHERE invoice_id = :i"), {"i": invoice_id}).scalar())
    due = dec(inv["amount"]) - paid
    amount = dec(body.amount)
    if amount > due:                                                                # BIL-5
        raise HTTPException(status_code=409, detail=f"The payment ({amount}) is more than the amount still due ({due}) (BIL-5)")
    db.execute(text("INSERT INTO payments (invoice_id, amount, method, payment_date, reference_no, received_by) "
                    "VALUES (:i, :a, :m, :d, :r, :u)"),
               {"i": invoice_id, "a": amount, "m": body.method, "d": body.payment_date or datetime.now().date(),
                "r": (body.reference_no or "").strip() or None, "u": user.user_id})
    if amount == due:                                                               # BIL-5: Paid only when payments equal the amount
        db.execute(text("UPDATE invoices SET status = 'Paid' WHERE invoice_id = :i"), {"i": invoice_id})
    db.commit()
    return _get_invoice(db, invoice_id)


@router.post("/invoices/{invoice_id}/cancel", response_model=InvoiceRow)
def cancel_invoice(invoice_id: int, body: InvoiceCancelRequest, db: Session = Depends(get_db)):
    require_role(db, body.user_id, {"billing_clerk"})
    inv = db.execute(text("SELECT invoice_id, status FROM invoices WHERE invoice_id = :i" + for_update(db)),
                     {"i": invoice_id}).mappings().first()
    if inv is None:
        raise HTTPException(status_code=404, detail="Invoice not found")
    if inv["status"] != "Unpaid":
        raise HTTPException(status_code=409, detail="Only an 'Unpaid' invoice can be cancelled (BIL-6)")
    if db.execute(text("SELECT 1 FROM payments WHERE invoice_id = :i"), {"i": invoice_id}).first():
        raise HTTPException(status_code=409, detail="This invoice already has a payment, so it cannot be cancelled (BIL-6)")
    db.execute(text("UPDATE invoices SET status = 'Cancelled' WHERE invoice_id = :i"), {"i": invoice_id})
    db.commit()
    return _get_invoice(db, invoice_id)
