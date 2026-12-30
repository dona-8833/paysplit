
from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.session import get_db

router = APIRouter()


@router.api_route("/health/db", methods=["GET", "HEAD"])
def database_health(db: Session = Depends(get_db)) -> dict[str, datetime | str]:
    current_time, server_version = db.execute(
        text("SELECT now(), version()")
    ).one()

    return {"now": current_time, "version": server_version}
