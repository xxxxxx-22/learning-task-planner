import type { Metadata } from "next";
import BudgetChecker from "./budget-checker";

export const metadata: Metadata = { title: "学习时间预算检查器" };

export default function BudgetCheckerPage() {
  return <BudgetChecker />;
}
