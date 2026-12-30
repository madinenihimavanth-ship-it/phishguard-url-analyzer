import { levelColors, type RiskLevel } from "@/lib/analyzer";

export default function RiskBadge({ level }: { level: RiskLevel }) {
  const colors = levelColors(level);
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${colors.badge}`}
    >
      {level}
    </span>
  );
}
