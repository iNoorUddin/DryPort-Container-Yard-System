"""Small helpers shared by the new routers (appointments_manage, billing, gate_out, lookups)."""
from datetime import date, datetime, time
from decimal import Decimal

from sqlalchemy import text


def for_update(db) -> str:
    """' FOR UPDATE' on PostgreSQL (row lock, YRD-9 style), nothing on other databases."""
    return " FOR UPDATE" if db.get_bind().dialect.name == "postgresql" else ""


def to_dt(v) -> datetime:
    return v if isinstance(v, datetime) else datetime.fromisoformat(str(v))


def to_date(v) -> date:
    if isinstance(v, datetime):
        return v.date()
    return v if isinstance(v, date) else date.fromisoformat(str(v)[:10])


def to_time(v) -> time:
    return v if isinstance(v, time) else time.fromisoformat(str(v))


def setting(db, key: str, default: str) -> str:
    """Value of one row of the settings table (all values are text)."""
    value = db.execute(text("SELECT setting_value FROM settings WHERE setting_key = :k"), {"k": key}).scalar()
    return value if value is not None else default


def dec(v) -> Decimal:
    return Decimal(str(v)).quantize(Decimal("0.01"))
