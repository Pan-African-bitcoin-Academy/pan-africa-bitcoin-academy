import type { Metadata } from "next";

export const metadata: Metadata = {
  title: 'About Us',
  description:
    'Learn about PanAfrican Bitcoin Academy — the first Eritrea-based Bitcoin academy empowering learners across Eritrea, Uganda, and Africa with practical Bitcoin education and self-custody skills.',
  alternates: {
    canonical: '/about',
  },
  openGraph: {
    title: 'About Us | PanAfrican Bitcoin Academy',
    description:
      'Learn about PanAfrican Bitcoin Academy — the first Eritrea-based Bitcoin academy empowering learners across Eritrea, Uganda, and Africa with practical Bitcoin education.',
    url: '/about',
  },
};

export default function AboutLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
