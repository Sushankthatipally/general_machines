import { Noto_Sans_Thai } from "next/font/google";
import "./report.css";

const thai = Noto_Sans_Thai({ subsets: ["thai"], weight: ["400", "500", "600"], variable: "--font-thai" });

export default function ReportLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${thai.variable} report-root`}>{children}</div>;
}
