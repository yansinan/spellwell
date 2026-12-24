# 练习流程与出题顺序

## 0. 默认选择

- 自动选择所有 `practiced > 0 && !mastered` 的单元；
- 完全 mastered 默认不加入；
- 复习单元全部 completed 且题量有空间时，自动加一个下一个新单元；
- 设计页保留；旧单元以只读“自动复习”显示，只有下一个新单元可勾选；孩子点 Start。

## 1. 会话顺序

每次练习固定四段，从稳定到新授再到巩固：

```text
1. Warm-up  修复到期错词
2. Review   到期复习
3. New      新词
4. Practice 巩固/填充
```

界面在题型上方显示当前阶段（`WARM-UP / REVIEW / NEW WORD / PRACTICE`）。
不会再把错词、到期词、新词随机混在一起。

## 2. 题型策略

| 阶段 | 题型 |
|---|---|
| 修复 | 按错误画像：TRANSPOSITION→T-REORDER，SUBSTITUTION→T-EDIT，OMISSION→T-FILL，BOUNDARY→T-SEGMENT |
| probe | 有句子→T-CLOZE，无句子→T-JUDGE-FIX |
| 新词 | Review 模式→T-SEQUENCE；Effort 模式→T-FILL |
| 到期复习 | interval < 2→T-FILL；interval ≥ 2→T-TYPE |
| 巩固 | Review→T-FILL；Effort→T-TYPE |

原则：

- 新词先“搭出来”，不是直接默写；
- 到期词逐步转向回忆（T-TYPE）；
- 错词永远优先修复，不被 mode 覆盖；
- T-MATCH 是组合强化旁路，最多 1 题。

## 3. 记忆曲线

- 错词次日必现；
- 到期词按 interval 进入 Review；
- 答对升级 interval，答错降档；
- probe 用于假掌握抽查；
- 练习结束的错词仍由 Scheduler 记录，下一次回来。

## 4. 错误重试

答错后：

- 显示正确答案；
- 不进入下一题；
- 允许重试到正确；
- 只把第一次作答写入学习状态；
- 因此错词仍按记忆曲线复习，不会被重试掩盖。

## 5. 提示策略

- 中文语义为主；
- 中文提示时同屏附 IPA；
- 低年级不单独用 IPA；
- 句子提示只用于 T-CLOZE；
- T-TYPE 不显示目标词。

## 6. 输入体验

- T-TYPE 只用中文语义/音标提示，不显示目标单词；句子提示留给 T-CLOZE；
- T-TYPE/T-EDIT/T-CLOZE 自动聚焦输入框；
- 输入正确时自动提交，不需回车；
- 填空/选择类题型只在答案正确时自动确认；填满但错误不自动判错，可继续修改；
- 操作区只有提示色 `Don't know`（不再有 Check）：显式放弃，不管当前答案是否完整/正确，一律按错误记录并显示答案；
- 输入框 Enter 只确认已经正确的输入；错误答案不因回车判错；IME composition 期间不会提交；
- Enter 在反馈区仍可触发 Try again，不替代正在自动推进的下一题。
- 所有题型（含拖拽、交换、分类、切分）的自动确认都经同一 `preview` 判定；T-REORDER 重复字母按可见文本判对；
- 触摸在 `pointerup` 即时处理，不等待合成 click；root 监听只归属当前练习视图；
- `Don't know` / `Clear` 在焦点环内，可方向键/Tab 到达并用 Enter/Space 激活。
- 点击优先：按下到抬起位移 ≤18px 仍算点击，按按下时控件生效（漂到控件外抬起也算）；T-SEQUENCE 超过 18px 才启动拖拽与插入预览（ADR-0060）；
- 同一题内选择更新不重播入场动画；答案控件 `touch-action: none`，触屏无 hover 位移；
- 键盘按住 Enter/Space 不重复触发；T-FILL 初始焦点在字母块、填完聚焦刚填空位；重绘焦点按同组相邻控件恢复；操作按钮上 →/← 回到第一/最后答案控件。

## 7. 结束页

先正确率（first-try），再鼓励语，再错词列表。
