"""User management for the Admin: list, add, deactivate / activate and set a password (USR-1, USR-4).

Same style as the other routers: the caller's user_id is checked with require_role(..., {"admin"}).
Passwords are stored as bcrypt hashes and are never returned."""
from datetime import datetime
from typing import Literal

import bcrypt
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.services.common import require_role

router = APIRouter(prefix="/users", tags=["users"])

Role = Literal["admin", "gate_officer", "yard_supervisor", "documentation_clerk", "billing_clerk"]   # USR-2
COLUMNS = "user_id, login_name, full_name, role, is_active, created_at"


class UserRow(BaseModel):
    user_id: int
    login_name: str
    full_name: str
    role: str
    is_active: bool
    created_at: datetime


class UserCreateRequest(BaseModel):
    user_id: int                                       # the Admin who is doing this
    login_name: str = Field(min_length=3, max_length=50, pattern=r"^[A-Za-z0-9_.-]+$")
    full_name: str = Field(min_length=1, max_length=100)
    role: Role
    password: str = Field(min_length=6, max_length=72)   # bcrypt reads at most 72 bytes


class UserActiveRequest(BaseModel):
    user_id: int
    is_active: bool


class UserPasswordRequest(BaseModel):
    user_id: int
    password: str = Field(min_length=6, max_length=72)


def _hash(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def _row(db: Session, sql: str, params: dict):
    row = db.execute(text(sql), params).mappings().first()
    return row


@router.get("", response_model=list[UserRow])
def list_users(user_id: int, db: Session = Depends(get_db)):
    require_role(db, user_id, {"admin"})                                            # USR-3
    rows = db.execute(text(f"SELECT {COLUMNS} FROM users ORDER BY user_id")).mappings().all()
    return [UserRow(**r) for r in rows]


@router.post("", response_model=UserRow, status_code=201)
def create_user(body: UserCreateRequest, db: Session = Depends(get_db)):
    require_role(db, body.user_id, {"admin"})
    try:
        row = _row(db,
                   f"INSERT INTO users (login_name, password_hash, full_name, role) "
                   f"VALUES (:login, :hash, :name, :role) RETURNING {COLUMNS}",
                   {"login": body.login_name, "hash": _hash(body.password), "name": body.full_name, "role": body.role})
        db.commit()
    except IntegrityError:                                                          # login_name is UNIQUE (DAT-2)
        db.rollback()
        raise HTTPException(status_code=409, detail="This login name already exists")
    return UserRow(**row)


@router.post("/{target_id}/active", response_model=UserRow)
def set_active(target_id: int, body: UserActiveRequest, db: Session = Depends(get_db)):
    require_role(db, body.user_id, {"admin"})
    if target_id == body.user_id and not body.is_active:
        raise HTTPException(status_code=400, detail="You cannot deactivate your own account")
    row = _row(db, f"UPDATE users SET is_active = :a WHERE user_id = :id RETURNING {COLUMNS}",
               {"a": body.is_active, "id": target_id})                              # USR-4: deactivate, never delete
    if row is None:
        db.rollback()
        raise HTTPException(status_code=404, detail="User not found")
    db.commit()
    return UserRow(**row)


@router.post("/{target_id}/password", response_model=UserRow)
def set_password(target_id: int, body: UserPasswordRequest, db: Session = Depends(get_db)):
    require_role(db, body.user_id, {"admin"})
    row = _row(db, f"UPDATE users SET password_hash = :h WHERE user_id = :id RETURNING {COLUMNS}",
               {"h": _hash(body.password), "id": target_id})
    if row is None:
        db.rollback()
        raise HTTPException(status_code=404, detail="User not found")
    db.commit()
    return UserRow(**row)
