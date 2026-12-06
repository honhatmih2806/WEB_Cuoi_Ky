import json, os, subprocess, sys, uuid
from datetime import datetime
from typing import Optional
from fastapi import APIRouter, Depends, BackgroundTasks
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy import func
from core.database import get_db
from core.envelope import ApiResponse
from core.security import require_admin
from models.entities import Store, Order, ImportBatch, ImportItem, RestockRequest, StoreInventory, User, Product
from services.import_service import run_import

router = APIRouter(prefix="/admin", tags=["Admin Chain"])
class StoreInput(BaseModel):
    code: str = Field(..., min_length=2)
    name: str
    address: str = ""
    phone: Optional[str] = None
    is_active: bool = True
class RestockDecision(BaseModel):
    status: str

@router.get("/stores")
def stores(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    rows = db.query(Store).all(); data=[]
    for s in rows:
        orders = db.query(Order).filter(Order.store_id == s.id, Order.order_status != "CANCELLED").all()
        data.append({"id": s.id, "code": s.code, "name": s.name, "address": s.address, "phone": s.phone, "is_active": s.is_active, "total_orders": len(orders), "total_revenue": sum(o.final_amount for o in orders)})
    return ApiResponse.ok(data=data)

@router.post("/stores", status_code=201)
def create_store(payload: StoreInput, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    if db.query(Store).filter(Store.code == payload.code.upper()).first(): return ApiResponse.ok(data={"message": "Chi nhánh đã tồn tại"})
    row=Store(code=payload.code.upper(), name=payload.name, address=payload.address, phone=payload.phone, is_active=payload.is_active); db.add(row); db.commit(); db.refresh(row)
    return ApiResponse.ok(data={"id": row.id, "code": row.code})

@router.get("/imports")
def imports(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return ApiResponse.ok(data=[{"id": b.id, "batch_code": b.batch_code, "source_name": b.source_name, "total_items": b.total_items, "category_summary": b.category_summary, "status": b.status, "created_at": b.created_at.isoformat(), "alerts": sum(1 for i in b.items if (i.price_diff_percent or 0) > 10)} for b in db.query(ImportBatch).order_by(ImportBatch.created_at.desc()).all()])

@router.get("/imports/{batch_id}")
def import_detail(batch_id: str, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    b=db.query(ImportBatch).filter(ImportBatch.id == batch_id).first()
    if not b: return ApiResponse.ok(data=[])
    return ApiResponse.ok(data=[{"sku": i.sku, "product_title": i.product_title, "category_name": i.category_name, "previous_price": i.previous_price, "new_price": i.new_price, "price_diff": i.price_diff, "price_diff_percent": i.price_diff_percent, "alert": (i.price_diff_percent or 0) > 10, "quantity_added": i.quantity_added} for i in b.items])

@router.post("/imports/auto")
def auto_import(background_tasks: BackgroundTasks, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    background_tasks.add_task(run_import)
    return ApiResponse.ok(data={"status": "QUEUED", "message": "Đã xếp hàng tiến trình nhập tự động"})

@router.get("/restock-requests")
def restocks(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    rows=db.query(RestockRequest).order_by(RestockRequest.created_at.desc()).all()
    return ApiResponse.ok(data=[{"id":r.id,"store_id":r.store_id,"product_id":r.product_id,"requested_qty":r.requested_qty,"status":r.status,"note":r.note,"created_at":r.created_at.isoformat()} for r in rows])

@router.patch("/restock-requests/{request_id}")
def decide_restock(request_id: str, payload: RestockDecision, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    row=db.query(RestockRequest).filter(RestockRequest.id == request_id).first()
    if not row or payload.status not in {"APPROVED","REJECTED"}: return ApiResponse.ok(data={"updated": False})
    row.status=payload.status
    if payload.status == "APPROVED":
        inv=db.query(StoreInventory).filter(StoreInventory.store_id==row.store_id, StoreInventory.product_id==row.product_id).first()
        if inv: inv.stock += row.requested_qty
    db.commit(); return ApiResponse.ok(data={"updated": True, "status": row.status})
