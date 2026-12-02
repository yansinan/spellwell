# ADR-0051：练习设计页统一中文，模式改名「简单 / 挑战」

- **状态**：Accepted
- **日期**：2026-12-02
- **影响条款**：DESIGN §2.1、AGENTS §4 第 7 条
- **相关**：`src/ui/PracticeSetupScreen.js`、`src/core/practiceLimits.js`、ADR-0046

## 背景

设计页原来中英混排：标题 `Ready to spell?`、组成 `6 q · 3 review · 8 new`、区块
`Mode`、按钮 `Start practice`，而单元名是中文。同一视觉层级出现两种语言。

同时模式名 `Review / Effort` 与组成里的 `review` 撞词：模式选 Review、组成却是
`REVIEW 0`，看起来像"点了会没有题"。实际上模式控制的是**每轮新词上限**
（`NEW_WORDS_BY_MODE = { review: 4, effort: 8 }`），与"复习题数量"无关。

## 决定

### D1：设计页文案统一中文

```text
准备好拼写了吗？ / 本次练习 · N 题 / 复习 · 新词 · 巩固
年级 / 单元 / 模式 / 简单 · 挑战 / 开始练习
```

品牌名 `SpellWell` 保留英文；`data-*`、aria-label、title 里的调试/无障碍文案不改。

### D2：模式改名，脱离 review 这个词

- `简单`（mode=`review`）：少推新词
- `挑战`（mode=`effort`）：多推新词

数值上限放进 `title`（日常最多 4 / 8 个新词），不在按钮上写死数字：
第一次练新单元时按目标题量出题（ADR-0046），本轮 6 题全是新词会与
"最多 4 个新词"矛盾。

### D3：练习页保持英文

AGENTS §4 第 7 条「学习端题目/操作不出现中文」仍然适用于**做题页面**
（BUILD THE WORD / Check / Clear / Sound / Stats）。本次只统一**练习设计页**。
DESIGN 原文允许"练习设计的年级/单元导航可用中文"，本 ADR 把它扩到整个设计页。

## 后果

- 设计页无中英混排；"Review 模式但 0 道复习题"的误读消失。
- 做题页仍是全英文，孩子进入练习后不会看到中文提示。
- 后台练习设置页的 `努力（Effort）` 选项文案仍带英文，属于家长端，未改。

## 验证

- `node tests/runTests.js --phase=p12` 303 passed
- 360px 浏览器实测：仅剩品牌名与同步图标为非中文，无横向溢出
