import logging
import smtplib
from email.message import EmailMessage
from core.config import settings

logger = logging.getLogger("utetech.email")

def smtp_configured() -> bool:
    return all((settings.SMTP_HOST, settings.SMTP_USER, settings.SMTP_PASSWORD))

def send_code(to_email: str, code: str, subject: str, body: str) -> None:
    if not smtp_configured():
        logger.warning("[DEV OTP FALLBACK] %s -> %s: %s", subject, to_email, code)
        print(f"[DEV OTP FALLBACK] {to_email}: {code}")
        return
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings.SMTP_FROM or settings.SMTP_USER
    msg["To"] = to_email
    msg.set_content(body)
    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as smtp:
            if settings.SMTP_TLS:
                smtp.starttls()
            smtp.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            smtp.send_message(msg)
    except Exception:
        logger.exception("SMTP send failed; continuing in dev-safe mode")
        print(f"[DEV OTP FALLBACK] {to_email}: {code}")

def send_otp(to_email: str, code: str) -> None:
    send_code(to_email, code, "Mã xác thực UteTechStore", f"Mã OTP của bạn là {code}. Mã có hiệu lực 10 phút.")

def send_order_confirmation(to_email: str, order_code: str, code: str) -> None:
    send_code(to_email, code, f"Xác nhận đơn hàng {order_code}", f"Đơn hàng {order_code} đã được tiếp nhận. Mã OTP xác nhận: {code}.")
