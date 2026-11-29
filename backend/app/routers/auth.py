"""POST /auth/login: check login name + password and say who the user is (USR-1, USR-3).

Simple login (no token): the frontend keeps the returned user_id and sends it in the
body of the other POST requests, as before. A token (JWT) can be added later."""
import bcrypt
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import get_db

router = APIRouter(prefix="/auth", tags=["auth"])


class LoginRequest(BaseModel):
    login_name: str = Field(min_length=1, max_length=50)
    password: str = Field(min_length=1, max_length=72)     # bcrypt reads at most 72 bytes


class LoginResult(BaseModel):
    user_id: int
    login_name: str
    full_name: str
    role: str


def _password_ok(password: str, stored_hash: str) -> bool:
    """Compare the typed password with the stored bcrypt hash."""
    try:
        return bcrypt.checkpw(password.encode("utf-8"), stored_hash.encode("utf-8"))
    except ValueError:       # stored value is not a real bcrypt hash (e.g. an old placeholder)
        return False


@router.post("/login", response_model=LoginResult)
def login(body: LoginRequest, db: Session = Depends(get_db)):
    row = db.execute(
        text("SELECT user_id, login_name, password_hash, full_name, role, is_active "
             "FROM users WHERE login_name = :name"),
        {"name": body.login_name},
    ).mappings().first()
    # Same message for "no such user" and "wrong password", so nobody can guess login names.
    if row is None or not _password_ok(body.password, row["password_hash"]):
        raise HTTPException(status_code=401, detail="Wrong login name or password")
    if not row["is_active"]:                                                    # USR-4
        raise HTTPException(status_code=403, detail="This account is deactivated")
    return LoginResult(user_id=row["user_id"], login_name=row["login_name"],
                       full_name=row["full_name"], role=row["role"])
