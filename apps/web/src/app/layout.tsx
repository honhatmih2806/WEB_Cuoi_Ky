import React from 'react';
import './globals.css';

export const metadata = {
  title: 'UteTechStore — Siêu Thị Thiết Bị Điện Tử & Công Nghệ Cao Cấp',
  description:
    'Danh mục thiết bị công nghệ với thông số, nguồn tham chiếu, giá và tình trạng kho được trình bày rõ ràng.',
  keywords: 'UteTechStore, thiết bị công nghệ, MacBook, iPhone, NVIDIA, laptop, linh kiện, thông số kỹ thuật',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi">
      <body className="bg-white text-gray-950 min-h-screen antialiased selection:bg-gray-950 selection:text-white">
        {children}
      </body>
    </html>
  );
}
