import logging
import smtplib
from email.message import EmailMessage
from core.config import settings

logger = logging.getLogger("utetech.email")


def smtp_configured() -> bool:
    return all((
        (settings.SMTP_HOST or "").strip(),
        (settings.SMTP_USER or "").strip(),
        (settings.SMTP_PASSWORD or "").strip(),
    ))


def send_code(to_email: str, code: str, subject: str, body: str) -> bool:
    """Send an email via SMTP. Returns True if delivered via SMTP, False if fallback mode."""
    if not smtp_configured():
        logger.warning("[DEV OTP FALLBACK] SMTP chưa cấu hình | %s -> %s: %s", subject, to_email, code)
        print(f"[DEV OTP FALLBACK] {subject} -> {to_email}: {code}", flush=True)
        return False

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = (settings.SMTP_FROM or settings.SMTP_USER).strip()
    msg["To"] = to_email
    msg.set_content(body)

    try:
        with smtplib.SMTP(settings.SMTP_HOST.strip(), settings.SMTP_PORT, timeout=15) as smtp:
            smtp.ehlo()
            if settings.SMTP_TLS:
                smtp.starttls()
                smtp.ehlo()
            smtp.login(settings.SMTP_USER.strip(), settings.SMTP_PASSWORD.strip())
            smtp.send_message(msg)
        logger.info("[SMTP SENT] %s -> %s", subject, to_email)
        print(f"[SMTP SENT] {subject} -> {to_email}", flush=True)
        return True
    except Exception as exc:
        logger.exception("SMTP send failed (%s); falling back to dev-safe mode", exc)
        print(f"[SMTP ERROR -> DEV OTP FALLBACK] {to_email}: {code} ({exc})", flush=True)
        return False


def send_otp(to_email: str, code: str) -> bool:
    return send_code(
        to_email,
        code,
        "Mã xác thực OTP — UteTechStore",
        (
            f"Xin chào,\n\n"
            f"Mã xác thực OTP đăng ký tài khoản UteTechStore của bạn là: {code}\n"
            f"Mã có hiệu lực trong vòng 10 phút.\n\n"
            f"Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua email này.\n"
            f"— Đội ngũ UteTechStore"
        ),
    )


def send_order_confirmation(to_email: str, order_code: str, code: str) -> bool:
    return send_code(
        to_email,
        code,
        f"Xác nhận đơn hàng {order_code} — UteTechStore",
        (
            f"Xin chào,\n\n"
            f"Đơn hàng {order_code} của bạn đã được UteTechStore tiếp nhận.\n"
            f"Mã OTP xác nhận đơn hàng: {code}\n\n"
            f"— Đội ngũ UteTechStore"
        ),
    )


def send_password_reset_otp(to_email: str, code: str) -> bool:
    return send_code(
        to_email,
        code,
        "Đặt lại mật khẩu (OTP) — UteTechStore",
        (
            f"Xin chào,\n\n"
            f"Bạn vừa yêu cầu đặt lại mật khẩu cho tài khoản UteTechStore.\n"
            f"Mã OTP xác nhận của bạn là: {code}\n"
            f"Mã có hiệu lực trong vòng 10 phút.\n\n"
            f"Nếu bạn không yêu cầu đổi mật khẩu, vui lòng bỏ qua email này và không chia sẻ mã cho bất kỳ ai.\n"
            f"— Đội ngũ UteTechStore"
        ),
    )


def send_shipper_application_decision(
    to_email: str,
    full_name: str,
    store_name: str,
    approved: bool,
    reason: str | None = None,
) -> bool:
    if approved:
        subject = "Chúc mừng! Hồ sơ ứng tuyển Shipper đã được duyệt — UteTechStore"
        body = (
            f"Xin chào {full_name},\n\n"
            f"Hồ sơ ứng tuyển đối tác giao hàng (Shipper) của bạn tại chi nhánh {store_name} đã được PHÊ DUYỆT.\n"
            f"Tài khoản Shipper của bạn hiện đã được kích hoạt. Bạn có thể đăng nhập vào Cổng Giao Hàng để xem thông tin hồ sơ và nhận đơn phân công.\n\n"
            f"Chúc bạn làm việc thuận lợi cùng UteTechStore!\n"
            f"— Đội ngũ UteTechStore"
        )
        return send_code(to_email, "APPROVED", subject, body)

    subject = "Thông báo kết quả hồ sơ ứng tuyển Shipper — UteTechStore"
    reason_line = f"Lý do: {reason.strip()}\n\n" if reason and reason.strip() else ""
    body = (
        f"Xin chào {full_name},\n\n"
        f"Cảm ơn bạn đã quan tâm ứng tuyển vị trí Shipper tại chi nhánh {store_name}.\n"
        f"Rất tiếc, hồ sơ của bạn hiện chưa được phê duyệt.\n"
        f"{reason_line}"
        f"Nếu cần hỗ trợ thêm, vui lòng liên hệ quản lý chi nhánh hoặc tổng đài 1800-8899.\n"
        f"— Đội ngũ UteTechStore"
    )
    return send_code(to_email, "REJECTED", subject, body)
