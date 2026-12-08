'use client';

import React from 'react';

export const Footer: React.FC = () => {
  return (
    <footer className="mt-20 border-t border-brand-slate/15 bg-white text-brand-slate text-xs">
      {/* 4 Feature Pillars */}
      <div className="border-b border-brand-slate/15 bg-brand-light py-10 px-4">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-6">
          <div className="space-y-1.5 p-4 bg-white border border-brand-slate/15 border-t-2 border-t-brand-accent rounded-lg">
            <span className="text-[10px] font-bold text-brand-slate block tracking-wider uppercase">CAM KẾT XUẤT XỨ</span>
            <h4 className="font-bold text-brand-dark text-sm">100% Chính Hãng Phân Phối</h4>
            <p className="text-brand-slate text-xs leading-relaxed">
              Nhập khẩu chính ngạch trực tiếp từ Apple, NVIDIA, Sony, Dell, Samsung với đầy đủ CO/CQ và hóa đơn VAT.
            </p>
          </div>

          <div className="space-y-1.5 p-4 bg-white border border-brand-slate/15 border-t-2 border-t-brand-accent rounded-lg">
            <span className="text-[10px] font-bold text-brand-slate block tracking-wider uppercase">TIÊU CHUẨN BẢO HÀNH</span>
            <h4 className="font-bold text-brand-dark text-sm">Bảo Hành 1 Đổi 1 Tận Nơi</h4>
            <p className="text-brand-slate text-xs leading-relaxed">
              Thời hạn bảo hành 12 đến 24 tháng theo tiêu chuẩn toàn cầu, hỗ trợ đổi mới thiết bị trong 30 ngày đầu.
            </p>
          </div>

          <div className="space-y-1.5 p-4 bg-white border border-brand-slate/15 border-t-2 border-t-brand-accent rounded-lg">
            <span className="text-[10px] font-bold text-brand-slate block tracking-wider uppercase">VẬN CHUYỂN BẢO HIỂM</span>
            <h4 className="font-bold text-brand-dark text-sm">Giao Hỏa Tốc & Đồng Kiểm</h4>
            <p className="text-brand-slate text-xs leading-relaxed">
              Đóng thùng chống sốc 3 lớp, giao hàng trong 2 giờ tại nội thành và miễn phí vận chuyển bảo hiểm toàn quốc.
            </p>
          </div>

          <div className="space-y-1.5 p-4 bg-white border border-brand-slate/15 border-t-2 border-t-brand-accent rounded-lg">
            <span className="text-[10px] font-bold text-brand-slate block tracking-wider uppercase">HỖ TRỢ KỸ THUẬT</span>
            <h4 className="font-bold text-brand-dark text-sm">Chuyên Gia Tư Vấn 24/7</h4>
            <p className="text-brand-slate text-xs leading-relaxed">
              Đội ngũ kỹ sư phần cứng giàu kinh nghiệm hỗ trợ cài đặt môi trường AI, dựng phim 4K và benchmark phần mềm.
            </p>
          </div>
        </div>
      </div>

      {/* Main Corporate Information & Policies */}
      <div className="bg-brand-dark text-brand-light">
        <div className="max-w-7xl mx-auto px-4 py-12 grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-5 space-y-3">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded bg-brand-accent text-brand-dark font-black text-xs flex items-center justify-center">
                UTE
              </span>
              <span className="text-sm font-bold text-white tracking-tight">
                UteTechStore (UTE TECH STORE VIETNAM)
              </span>
            </div>

            <p className="text-brand-light/75 leading-relaxed text-xs max-w-md">
              Hệ sinh thái bán lẻ thiết bị điện tử và giải pháp công nghệ cao cấp. Chúng tôi tập trung vào trải nghiệm phần cứng đỉnh cao từ các thương hiệu công nghệ danh tiếng nhất thế giới.
            </p>

            <div className="space-y-1 text-[11px] text-brand-light/70 pt-1">
              <p><strong className="text-white">Giấy phép kinh doanh:</strong> 0109887766 do Sở KH&amp;ĐT cấp</p>
              <p><strong className="text-white">Hotline kỹ thuật:</strong> 1800-8899 (Miễn phí 24/7)</p>
              <p><strong className="text-white">Email:</strong> support@utetechstore.com</p>
            </div>
          </div>

          {/* Flagship Showrooms */}
          <div className="md:col-span-4 space-y-2 text-xs">
            <h4 className="font-bold text-brand-accent uppercase tracking-wider text-[11px]">
              Hệ Thống Flagship Showroom
            </h4>
            <div className="space-y-2 text-brand-light/80">
              <div>
                <strong className="text-white block">Showroom TP. Hồ Chí Minh:</strong>
                <span>Tòa nhà Bitexco Financial Tower, 2 Hải Triều, P. Bến Nghé, Quận 1</span>
              </div>
              <div>
                <strong className="text-white block">Showroom Hà Nội:</strong>
                <span>18 Phố Huế, Phường Hàng Bài, Quận Hoàn Kiếm</span>
              </div>
              <div>
                <strong className="text-white block">Showroom Đà Nẵng:</strong>
                <span>56 Nguyễn Văn Linh, Phường Nam Dương, Quận Hải Châu</span>
              </div>
            </div>
          </div>

          {/* Policies and Quick Links */}
          <div className="md:col-span-3 space-y-2 text-xs">
            <h4 className="font-bold text-brand-accent uppercase tracking-wider text-[11px]">
              Chính Sách & Quy Định
            </h4>
            <ul className="space-y-1.5 text-brand-light/80">
              <li>
                <a href="#terms" className="hover:text-brand-accent transition">Điều khoản &amp; Điều kiện sử dụng</a>
              </li>
              <li>
                <a href="#privacy" className="hover:text-brand-accent transition">Chính sách bảo mật thông tin</a>
              </li>
              <li>
                <a href="#shipping" className="hover:text-brand-accent transition">Quy định vận chuyển &amp; Giao nhận</a>
              </li>
              <li>
                <a href="#return" className="hover:text-brand-accent transition">Chính sách bảo hành &amp; Đổi trả 30 ngày</a>
              </li>
              <li>
                <a href="#about" className="hover:text-brand-accent transition">Giới thiệu UteTechStore Flagship</a>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="border-t border-brand-slate py-6 px-4 bg-brand-dark text-[11px] text-brand-light/70">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row justify-between items-center gap-3">
            <div>
              © 2026 UteTechStore • Tất cả quyền được bảo lưu.
            </div>
            <div className="flex items-center gap-3 text-brand-light/80 font-medium">
              <span>Phương thức thanh toán hỗ trợ:</span>
              <span className="text-white font-semibold">VietQR</span>
              <span className="text-brand-slate">•</span>
              <span className="text-white font-semibold">Visa / Mastercard</span>
              <span className="text-brand-slate">•</span>
              <span className="text-white font-semibold">COD Đồng Kiểm</span>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
};
