import React from 'react';
import { Be_Vietnam_Pro } from 'next/font/google';
import './globals.css';

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ['vietnamese', 'latin'],
  weight: ['400', '500', '600', '700', '800', '900'],
  variable: '--font-be-vietnam',
  display: 'swap',
});

export const metadata = {
  title: 'ProtechStore — Bảo vệ trải nghiệm công nghệ của bạn',
  description:
    'Danh mục thiết bị công nghệ với thông số, nguồn tham chiếu, giá và tình trạng kho được trình bày rõ ràng.',
  keywords: 'ProtechStore, thiết bị công nghệ, MacBook, iPhone, NVIDIA, laptop, linh kiện, thông số kỹ thuật',
  icons: {
    icon: '/images/logo-p.jpg',
    apple: '/images/logo-p.jpg',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi" className={beVietnamPro.variable}>
      <body className={`${beVietnamPro.className} text-brand-dark min-h-screen antialiased selection:bg-brand-accent selection:text-white`}>
        {children}
      </body>
    </html>
  );
}
