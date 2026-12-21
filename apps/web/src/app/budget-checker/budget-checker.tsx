"use client";

import { useState } from "react";
import Link from "next/link";
import { previewRedistribution } from "./redistribution";
import RedistributionPreview, { remainingLabel } from "./redistribution-preview";
import {
  checkStudyBudget,
  MAX_DAILY_MINUTES,
  MAX_STUDY_DAYS,
  type BudgetInput,
} from "./study-budget";
import styles from "./budget-checker.module.css";

const example: BudgetInput[] = [
  { available: "60", planned: "90" },
  { available: "90", planned: "60" },
];

const fields = [
  { key: "available", label: "可用时间" },
  { key: "planned", label: "计划投入" },
] as const;

type Trial = {
  inputs: BudgetInput[];
  kept?: boolean;
  previous?: BudgetInput[];
};

export default function BudgetChecker() {
  const [{ inputs, kept, previous }, setTrial] = useState<Trial>({ inputs: example });
  const budget = checkStudyBudget(inputs);
  const { days, totals } = budget;
  const preview = previewRedistribution(budget);

  // Replacing the trial also drops any decision or undo tied to the old inputs.
  function edit(next: BudgetInput[]) {
    setTrial({ inputs: next });
  }

  function applyPreview() {
    if (!preview?.canApply || kept) return;
    setTrial({
      inputs: inputs.map((day, index) => preview.plan[index] === days[index].planned
        ? day : { ...day, planned: String(preview.plan[index]) }),
      previous: inputs,
    });
  }

  function updateInput(index: number, key: keyof BudgetInput, value: string) {
    edit(inputs.map((day, dayIndex) => (dayIndex === index ? { ...day, [key]: value } : day)));
  }

  return (
    <div className={styles.page} lang="zh-CN">
      <nav className={styles.nav} aria-label="返回规划">
        <Link href="/planning">← 学习计划</Link>
      </nav>
      <header className={styles.header}>
        <h1>学习时间预算检查器</h1>
        <p>调整每天的学习时长，保持总投入不变。仅在本页试算，刷新后恢复示例，不修改正式计划。</p>
      </header>

      <div className={styles.layout}>
        <div className={styles.panel}>
          <section className={styles.summary} aria-labelledby="budget-result-heading">
            <div className={styles.row}>
              <h2 id="budget-result-heading">预算结果</h2>
              {totals && (
                <strong className={totals.overBudgetDays ? styles.over : styles.success}>
                  {totals.overBudgetDays ? `${totals.overBudgetDays} 天超出预算` : "每天都在预算内"}
                </strong>
              )}
            </div>
            <div aria-live="polite" aria-atomic="true">
              {totals ? (
                <dl>
                  <div><dt>总可用时间</dt><dd>{totals.available} 分钟</dd></div>
                  <div><dt>总计划投入</dt><dd>{totals.planned} 分钟</dd></div>
                  <div><dt>总差额</dt><dd>{totals.remaining === 0 ? "0 分钟" : remainingLabel(totals.remaining)}</dd></div>
                </dl>
              ) : (
                <p className={styles.result}>请修正每日输入，查看总预算。</p>
              )}
            </div>
          </section>
          <section aria-labelledby="daily-budget-heading">
            <div className={styles.panelHeader}>
              <h2 id="daily-budget-heading">每日安排</h2>
              <p id="minutes-hint">以分钟填写，每格为 0 至 {MAX_DAILY_MINUTES} 的整数。</p>
            </div>
            <div className={styles.days}>
              {inputs.map((input, index) => {
                const result = days[index];
                return (
                  <fieldset key={index} className={styles.day}>
                    <legend>第 {index + 1} 天</legend>
                    <div className={styles.inputs}>
                      {fields.map(({ key, label }) => (
                        <label key={key}>
                          {label}
                          <input
                            type="text"
                            inputMode="numeric"
                            autoComplete="off"
                            value={input[key]}
                            onChange={(event) => updateInput(index, key, event.target.value)}
                            aria-invalid={result[key] === null}
                            aria-describedby="minutes-hint"
                          />
                        </label>
                      ))}
                    </div>
                    <p className={result.remaining !== null && result.remaining < 0 ? styles.over : styles.result}>
                      {result.remaining === null ? "请填写有效的分钟数" : remainingLabel(result.remaining)}
                    </p>
                  </fieldset>
                );
              })}
            </div>
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.primary}
                onClick={() => edit([...inputs, { available: "0", planned: "0" }])}
                disabled={inputs.length >= MAX_STUDY_DAYS}
              >
                新增一天
              </button>
              <button
                type="button"
                onClick={() => edit(inputs.slice(0, -1))}
                disabled={inputs.length <= 1}
              >
                移除最后一天
              </button>
            </div>
          </section>
        </div>
        {preview && (
          <section className={`${styles.panel} ${styles.preview}`} aria-label="学习时间调配" aria-live="polite">
            <RedistributionPreview
              budget={budget}
              preview={preview}
              kept={!!kept}
              canUndo={!!previous}
              onKeep={(value) => setTrial({ inputs, kept: value })}
              onApply={applyPreview}
              onUndo={() => previous && edit(previous)}
            />
          </section>
        )}
      </div>
    </div>
  );
}
