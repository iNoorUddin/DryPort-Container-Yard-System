"""Small helpers shared by the routers: settings, role check, latest customs row."""
from datetime import time
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import CustomsRecord, Setting, User


def get_setting(db: Session, key: str) -> str:
    row = db.get(Setting, key)
    if row is None:
        raise HTTPException(status_code=500, detail=f"Setting '{key}' is missing in the settings table")
    return row.setting_value


def get_setting_int(db: Session, key: str) -> int:
    return int(get_setting(db, key))


def get_setting_time(db: Session, key: str) -> time:
    return time.fromisoformat(get_setting(db, key))       # "08:00" -> 08:00


def get_max_weights(db: Session) -> dict:
    """CNT-4: maximum loaded weight per container size (kg), from settings."""
    return {20: get_setting_int(db, "max_weight_20ft_kg"),
            40: get_setting_int(db, "max_weight_40ft_kg")}


def require_role(db: Session, user_id: int, allowed_roles: set) -> User:
    """USR-3: the user must exist, be active (USR-4) and have an allowed role.
    TEMPORARY: user_id comes from the request body until JWT login is added."""
    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise HTTPException(status_code=401, detail="Unknown or inactive user")
    if user.role not in allowed_roles:
        raise HTTPException(status_code=403,
                            detail=f"Role '{user.role}' is not allowed to do this action (USR-3)")
    return user


def latest_customs(db: Session, stay_id: int) -> Optional[CustomsRecord]:
    """Current customs status = newest row of the stay (CUS-1, CUS-4)."""
    return db.scalar(
        select(CustomsRecord)
        .where(CustomsRecord.stay_id == stay_id)
        .order_by(CustomsRecord.changed_at.desc(), CustomsRecord.customs_record_id.desc())
        .limit(1))