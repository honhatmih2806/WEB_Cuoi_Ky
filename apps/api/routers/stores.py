from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from core.database import get_db
from core.envelope import ApiResponse
from models.entities import Store

router = APIRouter(prefix="/stores", tags=["Stores"])

@router.get("")
def list_stores(db: Session = Depends(get_db)):
    return ApiResponse.ok(data=[{"id": s.id, "code": s.code, "name": s.name, "address": s.address, "phone": s.phone, "is_active": s.is_active} for s in db.query(Store).filter(Store.is_active == True).order_by(Store.name).all()])
