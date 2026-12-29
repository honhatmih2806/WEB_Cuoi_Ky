'use client';

import React, { useState } from 'react';
import { X } from 'lucide-react';

type PolicyKey = 'terms' | 'privacy' | 'shipping' | 'return' | 'about';

const POLICY_DOCS: Record<PolicyKey, { title: string; subtitle: string; sections: { heading: string; body: string }[] }> = {
  terms: {
    title: 'Điều Khoản & Điều Kiện Sử Dụng',
    subtitle: 'Quy định chung khi mua sắm và sử dụng hệ thống UteTechStore',
    sections: [
      {
        heading: '1. Tài khoản & Xác thực',
        body: 'Khách vãng lai được tự do xem, tìm kiếm và lọc sản phẩm. Khi tiến hành đặt hàng, người dùng cần đăng ký tài khoản và xác thực Email OTP để đảm bảo an toàn giao dịch và lưu lịch sử đơn hàng.',
      },
      {
        heading: '2. Giá bán & Tồn kho theo chi nhánh',
        body: 'Tồn kho và trạng thái kinh doanh được cập nhật theo từng chi nhánh (Quận 1, Thủ Đức, Hà Nội). Hệ thống khóa tồn kho nguyên tử (SELECT FOR UPDATE) tại thời điểm xác nhận đơn hàng để đảm bảo chính xác tuyệt đối.',
      },
      {
        heading: '3. Hủy đơn hàng',
        body: 'Khách hàng có thể chủ động hủy đơn ngay trên trang Hồ sơ (/profile) khi đơn đang ở trạng thái Chờ xác nhận (PENDING). Tồn kho sẽ được hoàn trả tức thì về chi nhánh.',
      },
    ],
  },
  privacy: {
    title: 'Chính Sách Bảo Mật Thông Tin',
    subtitle: 'Cam kết bảo vệ dữ liệu cá nhân & giao dịch khách hàng',
    sections: [
      {
        heading: '1. Dữ liệu thu thập',
        body: 'Hệ thống chỉ thu thập Họ tên, Email, Số điện thoại và Địa chỉ giao hàng phục vụ xác thực OTP, xuất hóa đơn và giao vận đơn hàng.',
      },
      {
        heading: '2. Bảo mật mật khẩu & Phân quyền',
        body: 'Mật khẩu người dùng được băm một chiều (PBKDF2-SHA256) và không lưu dạng văn bản thuần. Quyền truy cập được cô lập chặt chẽ theo 4 cấp (Guest, User, Manager, Admin).',
      },
      {
        heading: '3. Không chia sẻ bên thứ ba',
        body: 'Thông tin cá nhân và lịch sử mua hàng không được chia sẻ cho bất kỳ bên thứ ba nào ngoài đơn vị vận chuyển phục vụ giao đơn.',
      },
    ],
  },
  shipping: {
    title: 'Quy Định Vận Chuyển & Giao Nhận',
    subtitle: 'Hỗ trợ Giao Tiêu Chuẩn và Giao Hỏa Tốc theo chi nhánh',
    sections: [
      {
        heading: '1. Giao Tiêu Chuẩn (NORMAL — Miễn phí)',
        body: 'Đóng gói chống sốc 3 lớp, giao hàng toàn quốc từ 1 đến 3 ngày làm việc tùy khu vực.',
      },
      {
        heading: '2. Giao Hỏa Tốc (EXPRESS — Ưu tiên xử lý)',
        body: 'Đơn chọn mức Hỏa tốc được gắn nhãn ưu tiên duyệt và xuất kho trước tại chi nhánh bạn chọn, hỗ trợ giao nhanh trong ngày tại nội thành TP.HCM và Hà Nội.',
      },
      {
        heading: '3. Đồng kiểm khi nhận hàng',
        body: 'Hỗ trợ đồng kiểm ngoại quan và nguyên seal thiết bị trước khi thanh toán đối với phương thức COD.',
      },
    ],
  },
  return: {
    title: 'Chính Sách Bảo Hành & Đổi Trả 30 Ngày',
    subtitle: 'Tiêu chuẩn bảo hành chính hãng 12–24 tháng tại mọi chi nhánh',
    sections: [
      {
        heading: '1. Đổi mới 1 đổi 1 trong 30 ngày',
        body: 'Áp dụng cho sản phẩm phát sinh lỗi phần cứng từ nhà sản xuất trong 30 ngày đầu kể từ ngày giao hàng thành công.',
      },
      {
        heading: '2. Bảo hành chính hãng 12 – 24 tháng',
        body: 'Khách hàng có thể mang sản phẩm kèm mã đơn hàng đến bất kỳ chi nhánh nào thuộc chuỗi UteTechStore (Quận 1, Thủ Đức, Hà Nội) để được tiếp nhận bảo hành.',
      },
      {
        heading: '3. Điều kiện tiếp nhận',
        body: 'Sản phẩm còn nguyên tem/serial, không rơi vỡ, vào nước hoặc tự ý tháo mở trái quy định của hãng.',
      },
    ],
  },
  about: {
    title: 'Giới Thiệu Hệ Thống UteTechStore',
    subtitle: 'Nền tảng chuỗi bán lẻ thiết bị & linh kiện công nghệ minh bạch thông số',
    sections: [
      {
        heading: '1. Sứ mệnh minh bạch dữ liệu',
        body: 'UteTechStore chuẩn hóa thông số kỹ thuật, giá bán, nguồn tham chiếu và tồn kho theo từng chi nhánh giúp khách hàng dễ dàng đối chiếu trước khi mua.',
      },
      {
        heading: '2. Hệ thống chuỗi chi nhánh',
        body: 'Vận hành đồng bộ các cơ sở tại TP. Hồ Chí Minh (Quận 1, Thủ Đức) và Hà Nội với hệ thống điều phối tồn kho và quản trị tập trung.',
      },
      {
        heading: '3. Liên hệ hỗ trợ',
        body: 'Hotline kỹ thuật: 1800-8899 (Miễn phí) · Email: support@utetechstore.com.',
      },
    ],
  },
};

export const Footer: React.FC = () => {
  const [activePolicy, setActivePolicy] = useState<PolicyKey | null>(null);

  return (
    <footer className="mt-20 border-t border-gray-200 bg-gray-50 text-gray-600 text-xs">
      {/* 4 Feature Pillars */}
      <div className="border-b border-gray-200 py-10 px-4">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-6">
          <div className="space-y-1.5 p-4 bg-white border border-gray-200 rounded-lg">
            <span className="text-[10px] font-bold text-gray-400 block tracking-wider uppercase">01. CAM KẾT XUẤT XỨ</span>
            <h4 className="font-bold text-gray-950 text-sm">100% Chính Hãng Phân Phối</h4>
            <p className="text-gray-500 text-xs leading-relaxed">
              Đầy đủ thông số đối chiếu, nguồn tham chiếu minh bạch và hóa đơn VAT cho cá nhân &amp; doanh nghiệp.
            </p>
          </div>

          <div className="space-y-1.5 p-4 bg-white border border-gray-200 rounded-lg">
            <span className="text-[10px] font-bold text-gray-400 block tracking-wider uppercase">02. TIÊU CHUẨN BẢO HÀNH</span>
            <h4 className="font-bold text-gray-950 text-sm">Bảo Hành 1 Đổi 1 Trong 30 Ngày</h4>
            <p className="text-gray-500 text-xs leading-relaxed">
              Thời hạn bảo hành 12 đến 24 tháng theo tiêu chuẩn hãng, hỗ trợ tiếp nhận tại mọi chi nhánh.
            </p>
          </div>

          <div className="space-y-1.5 p-4 bg-white border border-gray-200 rounded-lg">
            <span className="text-[10px] font-bold text-gray-400 block tracking-wider uppercase">03. VẬN CHUYỂN BẢO HIỂM</span>
            <h4 className="font-bold text-gray-950 text-sm">Giao Hỏa Tốc &amp; Đồng Kiểm</h4>
            <p className="text-gray-500 text-xs leading-relaxed">
              Đóng thùng chống sốc 3 lớp, hỗ trợ giao hỏa tốc nội thành và miễn phí vận chuyển tiêu chuẩn toàn quốc.
            </p>
          </div>

          <div className="space-y-1.5 p-4 bg-white border border-gray-200 rounded-lg">
            <span className="text-[10px] font-bold text-gray-400 block tracking-wider uppercase">04. HỖ TRỢ KỸ THUẬT</span>
            <h4 className="font-bold text-gray-950 text-sm">Tư Vấn Cấu Hình Thực Tế</h4>
            <p className="text-gray-500 text-xs leading-relaxed">
              Đề xuất bộ thiết bị khớp đúng nhu cầu học tập, lập trình, đồ họa, gaming và tầm ngân sách thực tế.
            </p>
          </div>
        </div>
      </div>

      {/* Main Corporate Information & Policies */}
      <div className="max-w-7xl mx-auto px-4 py-12 grid grid-cols-1 md:grid-cols-12 gap-8">
        <div className="md:col-span-5 space-y-3">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded bg-gray-950 text-white font-black text-xs flex items-center justify-center">
              UTE
            </span>
            <span className="text-sm font-bold text-gray-950 tracking-tight">
              UteTechStore (UTE TECH STORE VIETNAM)
            </span>
          </div>

          <p className="text-gray-500 leading-relaxed text-xs max-w-md">
            Hệ thống chuỗi bán lẻ thiết bị điện tử, laptop, màn hình và linh kiện PC với thông số minh bạch và tồn kho đồng bộ theo từng chi nhánh.
          </p>

          <div className="space-y-1 text-[11px] text-gray-500 pt-1">
            <p><strong>Giấy phép kinh doanh:</strong> 0109887766 do Sở KH&amp;ĐT cấp</p>
            <p><strong>Hotline kỹ thuật:</strong> 1800-8899 (Miễn phí)</p>
            <p><strong>Email:</strong> support@utetechstore.com</p>
          </div>
        </div>

        {/* Flagship Showrooms (Synced with real DB stores) */}
        <div className="md:col-span-4 space-y-2 text-xs">
          <h4 className="font-bold text-gray-950 uppercase tracking-wider text-[11px]">
            Hệ Thống Chi Nhánh UteTechStore
          </h4>
          <div className="space-y-2 text-gray-600">
            <div>
              <strong className="text-gray-900 block">Chi nhánh Quận 1 (CN-Q1):</strong>
              <span>TP. Hồ Chí Minh — Trung tâm trưng bày &amp; bảo hành</span>
            </div>
            <div>
              <strong className="text-gray-900 block">Chi nhánh Thủ Đức (CN-THUDUC):</strong>
              <span>TP. Thủ Đức, TP. Hồ Chí Minh — Khu vực Làng Đại học</span>
            </div>
            <div>
              <strong className="text-gray-900 block">Chi nhánh Hà Nội (CN-HANOI):</strong>
              <span>Hà Nội — Trung tâm phân phối khu vực phía Bắc</span>
            </div>
          </div>
        </div>

        {/* Interactive Policy Links (No dead # links) */}
        <div className="md:col-span-3 space-y-2 text-xs">
          <h4 className="font-bold text-gray-950 uppercase tracking-wider text-[11px]">
            Chính Sách &amp; Quy Định
          </h4>
          <ul className="space-y-1.5 text-gray-600">
            {[
              { key: 'terms' as PolicyKey, label: 'Điều khoản & Điều kiện sử dụng' },
              { key: 'privacy' as PolicyKey, label: 'Chính sách bảo mật thông tin' },
              { key: 'shipping' as PolicyKey, label: 'Quy định vận chuyển & Giao nhận' },
              { key: 'return' as PolicyKey, label: 'Chính sách bảo hành & Đổi trả 30 ngày' },
              { key: 'about' as PolicyKey, label: 'Giới thiệu UteTechStore' },
            ].map((item) => (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={() => setActivePolicy(item.key)}
                  className="text-left hover:text-black hover:underline underline-offset-2 transition"
                >
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Bottom Bar */}
      <div className="border-t border-gray-200 py-6 px-4 bg-white text-[11px] text-gray-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row justify-between items-center gap-3">
          <div>© 2026 UteTechStore • Tất cả quyền được bảo lưu.</div>
          <div className="flex items-center gap-3 text-gray-600 font-medium">
            <span>Phương thức thanh toán hỗ trợ:</span>
            <span className="text-gray-950 font-semibold">VietQR</span>
            <span>•</span>
            <span className="text-gray-950 font-semibold">COD Đồng Kiểm</span>
          </div>
        </div>
      </div>

      {/* Policy Detail Modal */}
      {activePolicy && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onMouseDown={() => setActivePolicy(null)}
        >
          <div
            className="w-full max-w-xl bg-white border border-gray-200 rounded-2xl shadow-2xl overflow-hidden max-h-[88vh] flex flex-col"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-gray-200 bg-gray-50 flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-gray-950">{POLICY_DOCS[activePolicy].title}</h3>
                <p className="text-[11px] text-gray-500 mt-0.5">{POLICY_DOCS[activePolicy].subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setActivePolicy(null)}
                className="p-1.5 rounded-lg hover:bg-gray-200 text-gray-500 hover:text-black transition"
                aria-label="Đóng"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 sm:p-6 overflow-y-auto space-y-4 flex-1 text-gray-700 leading-relaxed">
              {POLICY_DOCS[activePolicy].sections.map((sec, idx) => (
                <div key={idx} className="space-y-1">
                  <h4 className="text-xs font-bold text-gray-950">{sec.heading}</h4>
                  <p className="text-xs text-gray-600">{sec.body}</p>
                </div>
              ))}
            </div>
            <div className="p-4 border-t border-gray-200 bg-gray-50 flex justify-end">
              <button
                type="button"
                onClick={() => setActivePolicy(null)}
                className="px-4 py-2 bg-gray-950 hover:bg-black text-white text-xs font-semibold rounded-lg"
              >
                Đã hiểu &amp; Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </footer>
  );
};
