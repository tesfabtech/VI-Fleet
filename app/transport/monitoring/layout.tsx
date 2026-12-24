import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Fleet Monitoring | VI-Fleet",
  description: "Real-time vehicle operational status monitoring and event detection",
};

export default function MonitoringLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
