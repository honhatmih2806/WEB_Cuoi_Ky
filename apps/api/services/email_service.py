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


def send_preorder_eta_email(
    to_email: str,
    customer_name: str,
    preorder_code: str,
    product_title: str,
    store_name: str,
    quantity: int,
    estimated_days: int,
    expected_date_str: str,
    note: str | None = None,
) -> bool:
    note_line = f"Ghi chú từ cửa hàng: {note.strip()}\n\n" if note and note.strip() else ""
    return send_code(
        to_email,
        preorder_code,
        f"Đặt trước {preorder_code} đã được duyệt — Dự kiến về sau {estimated_days} ngày | UteTechStore",
        (
            f"Xin chào {customer_name},\n\n"
            f"Yêu cầu đặt trước mã {preorder_code} của bạn đã được cửa hàng {store_name} xác nhận!\n"
            f"- Sản phẩm: {product_title}\n"
            f"- Số lượng đặt trước: {quantity}\n"
            f"- Thời gian hàng về dự kiến: khoảng {estimated_days} ngày (dự kiến ngày {expected_date_str})\n\n"
            f"{note_line}"
            f"Ngay khi hàng về tới kho chi nhánh, chúng tôi sẽ gửi thông báo kèm link thanh toán trực tiếp cho bạn.\n"
            f"— Đội ngũ UteTechStore"
        ),
    )


def send_preorder_payment_link_email(
    to_email: str,
    customer_name: str,
    preorder_code: str,
    product_title: str,
    store_name: str,
    quantity: int,
    payment_link: str,
    payment_deadline_str: str | None = None,
) -> bool:
    deadline_line = (
        f"Lưu ý quan trọng: Vui lòng hoàn tất thanh toán trong vòng 7 ngày (hạn chót: {payment_deadline_str}). "
        f"Nếu quá 7 ngày không thanh toán, Quản lý chi nhánh có quyền hủy suất đặt trước và mở bán lại sản phẩm.\n\n"
        if payment_deadline_str
        else "Lưu ý: Vui lòng hoàn tất thanh toán trong vòng 7 ngày kể từ khi nhận thông báo này.\n\n"
    )
    return send_code(
        to_email,
        preorder_code,
        f"Hàng đặt trước {preorder_code} đã về kho — Thanh toán trong 7 ngày | UteTechStore",
        (
            f"Xin chào {customer_name},\n\n"
            f"Tin vui! Sản phẩm bạn đặt trước (mã {preorder_code}) đã về kho tại chi nhánh {store_name}:\n"
            f"- Sản phẩm: {product_title}\n"
            f"- Số lượng giữ riêng cho bạn: {quantity}\n\n"
            f"Vui lòng bấm vào đường dẫn dưới đây để tiến hành thanh toán và xác nhận giao hàng:\n"
            f"{payment_link}\n\n"
            f"{deadline_line}"
            f"Cảm ơn bạn đã tin tưởng mua sắm tại UteTechStore!\n"
            f"— Đội ngũ UteTechStore"
        ),
    )


def send_preorder_overdue_cancelled_email(
    to_email: str,
    customer_name: str,
    preorder_code: str,
    product_title: str,
    store_name: str,
    deadline_str: str | None = None,
) -> bool:
    dl_text = f" (hạn chót {deadline_str})" if deadline_str else ""
    return send_code(
        to_email,
        preorder_code,
        f"Đơn đặt trước {preorder_code} đã bị hủy do quá hạn thanh toán 7 ngày — UteTechStore",
        (
            f"Xin chào {customer_name},\n\n"
            f"Đơn đặt trước mã {preorder_code} cho sản phẩm \"{product_title}\" tại chi nhánh {store_name} "
            f"đã bị Quản lý chi nhánh hủy do quá thời hạn thanh toán 7 ngày{dl_text}.\n\n"
            f"Số lượng giữ suất trước đó đã được mở bán tự do trở lại trên hệ thống. "
            f"Nếu bạn vẫn có nhu cầu mua sản phẩm, vui lòng truy cập UteTechStore để đặt mua lại hoặc liên hệ hotline 1800-8899.\n"
            f"— Đội ngũ UteTechStore"
        ),
    )


def send_preorder_rejected_email(
    to_email: str,
    customer_name: str,
    preorder_code: str,
    product_title: str,
    reason: str | None = None,
) -> bool:
    reason_line = f"Lý do: {reason.strip()}\n\n" if reason and reason.strip() else ""
    return send_code(
        to_email,
        preorder_code,
        f"Thông báo về yêu cầu đặt trước {preorder_code} — UteTechStore",
        (
            f"Xin chào {customer_name},\n\n"
            f"Rất tiếc, yêu cầu đặt trước mã {preorder_code} cho sản phẩm \"{product_title}\" hiện chưa thể đáp ứng.\n"
            f"{reason_line}"
            f"Vui lòng liên hệ hotline 1800-8899 hoặc chọn sản phẩm tương đương trên UteTechStore.\n"
            f"— Đội ngũ UteTechStore"
        ),
    )
