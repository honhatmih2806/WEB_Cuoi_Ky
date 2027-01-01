from datetime import datetime
from typing import Iterable, Optional
from sqlalchemy.orm import Session
from core.security import ADMIN_ROLES
from models.entities import Notification, User


def create_notification(
    db: Session,
    user_id: str,
    notif_type: str,
    title: str,
    message: str,
    action_url: Optional[str] = None,
    action_label: Optional[str] = None,
    related_id: Optional[str] = None,
) -> Notification:
    row = Notification(
        user_id=user_id,
        notif_type=notif_type,
        title=title[:255],
        message=message,
        action_url=action_url,
        action_label=action_label,
        related_id=related_id,
        is_read=False,
        created_at=datetime.utcnow(),
    )
    db.add(row)
    return row


def notify_store_managers(
    db: Session,
    store_id: str,
    notif_type: str,
    title: str,
    message: str,
    action_url: Optional[str] = None,
    action_label: Optional[str] = None,
    related_id: Optional[str] = None,
) -> int:
    managers = (
        db.query(User)
        .filter(User.store_id == store_id, User.role == "MANAGER", User.is_active == True)  # noqa: E712
        .all()
    )
    for m in managers:
        create_notification(
            db,
            user_id=m.id,
            notif_type=notif_type,
            title=title,
            message=message,
            action_url=action_url,
            action_label=action_label,
            related_id=related_id,
        )
    return len(managers)


def notify_admins(
    db: Session,
    notif_type: str,
    title: str,
    message: str,
    action_url: Optional[str] = None,
    action_label: Optional[str] = None,
    related_id: Optional[str] = None,
) -> int:
    admins = (
        db.query(User)
        .filter(User.role.in_(list(ADMIN_ROLES)), User.is_active == True)  # noqa: E712
        .all()
    )
    for a in admins:
        create_notification(
            db,
            user_id=a.id,
            notif_type=notif_type,
            title=title,
            message=message,
            action_url=action_url,
            action_label=action_label,
            related_id=related_id,
        )
    return len(admins)
