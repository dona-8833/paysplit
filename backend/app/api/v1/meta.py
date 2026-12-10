from fastapi import APIRouter

from app.modules.kyc.jurisdictions import jurisdictions

router = APIRouter(prefix="/meta", tags=["meta"])


@router.get("/countries")
def countries() -> list[dict[str, str]]:
    return [
        {"country_code": item.country_code, "name": item.name, "dial_code": item.dial_code}
        for item in jurisdictions()
        if item.enabled
    ]
