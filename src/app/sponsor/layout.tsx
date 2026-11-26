import type { Metadata } from "next";

export const metadata: Metadata = {
  title: 'Sponsor a Student',
  description:
    'Sponsor Bitcoin education in Africa. Support students at PanAfrican Bitcoin Academy in Eritrea, Uganda, and across the continent.',
  alternates: {
    canonical: '/sponsor',
  },
  openGraph: {
    title: 'Sponsor a Student | PanAfrican Bitcoin Academy',
    description:
      'Sponsor Bitcoin education in Africa. Support students at PanAfrican Bitcoin Academy in Eritrea, Uganda, and across the continent.',
    url: '/sponsor',
  },
};

export default function SponsorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
