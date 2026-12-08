---
title: 幻灯片
index: false
icon: chalkboard
category:
  - 幻灯片
---

这里是独立托管的静态 HTML 演示文稿分区，用于存放技术原理讲解、信号/信息安全专题与可视化分享 Deck。

每份幻灯片均基于纯静态 HTML/CSS/JS 引擎构建，支持浏览器直接全屏演示、多主题实时切换、可搜索总览网格、交互式 Canvas 原理演示以及独立弹出的**演讲者控制台**（含当前页/下一页实时预览、逐字稿与计时器）。

::: tip ⌨️ 通用快捷键速查
| 按键 | 功能 |
| --- | --- |
| `←` `→` / `Space` | 上一页 / 下一页 |
| `S` | 打开演讲者控制台（磁吸可拖拽 4 卡片：`CURRENT` / `NEXT` / 逐字稿 / 计时器） |
| `T` | 实时切换主题（`academic-paper` / `minimal-white` / `tokyo-night` / `blueprint`） |
| `O` | 打开可搜索幻灯片网格总览 |
| `N` | 底部快速展开/收起当前页逐字稿抽屉 |
| `F` / `A` | 切换全屏 / 重放当前页入场动画 |
:::

## 已收录 Deck

<div class="slides-card-grid">
  <div class="slides-deck-card">
    <div class="slides-deck-meta">
      <span class="slides-badge">11 Slides</span>
      <span class="slides-badge is-accent">academic-paper</span>
      <span class="slides-badge">隐写与 CTF 取证</span>
    </div>
    <h3>跨模态隐写与 CTF 取证 · 图像 / 音频 / 文本</h3>
    <p>系统剖析三大模态的信息隐藏与 CTF 取证流程：覆盖空域 LSB 与位平面、PNG Chunk / EOF、通道差分与 LSB 快速扫描、PCM 时域 LSB、STFT 高频语谱图、零宽字符 / 同形字 / SNOW 行尾空白，以及魔术字节、strings、内嵌文件提取。内嵌 X 光透视、位平面、PNG 结构、语谱图等交互式可视化。</p>
    <div class="slides-deck-actions">
      <a class="slides-btn is-primary" href="/slides/steglab/index.html" target="_blank" rel="noopener noreferrer">🚀 新窗口全屏演示</a>
      <a class="slides-btn" href="./steglab.html">📖 查看详情与内嵌预览</a>
    </div>
  </div>
</div>

---

## 目录索引

<Catalog />

<style>
.slides-card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 16px;
  margin: 16px 0 24px;
}

.slides-deck-card {
  border: 1px solid var(--vp-c-border, #e2e8f0);
  border-radius: 12px;
  padding: 20px 22px;
  background: var(--vp-c-bg-soft, #f8fafc);
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.05);
  display: flex;
  flex-direction: column;
  gap: 10px;
  transition: border-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;
}

.slides-deck-card:hover {
  border-color: var(--vp-c-accent, #2563eb);
  transform: translateY(-2px);
  box-shadow: 0 10px 26px rgba(15, 23, 42, 0.09);
}

.slides-deck-card h3 {
  margin: 0;
  font-size: 1.15rem;
}

.slides-deck-card p {
  margin: 0;
  font-size: 0.94rem;
  line-height: 1.65;
  color: var(--vp-c-text-2, #475569);
}

.slides-deck-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.slides-badge {
  font-size: 0.75rem;
  font-weight: 600;
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--vp-c-bg-elv, #ffffff);
  color: var(--vp-c-text-2, #475569);
  border: 1px solid var(--vp-c-border, #cbd5e1);
}

.slides-badge.is-accent {
  color: var(--vp-c-accent, #2563eb);
  border-color: var(--vp-c-accent, #2563eb);
}

.slides-deck-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 6px;
}

.slides-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: 8px;
  font-size: 0.9rem;
  font-weight: 600;
  text-decoration: none !important;
  border: 1px solid var(--vp-c-border, #cbd5e1);
  color: var(--vp-c-text-1, #0f172a) !important;
  background: var(--vp-c-bg, #ffffff);
  transition: border-color 0.15s ease, filter 0.15s ease;
}

.slides-btn:hover {
  border-color: var(--vp-c-accent, #2563eb);
}

.slides-btn.is-primary {
  background: var(--vp-c-accent, #2563eb);
  border-color: var(--vp-c-accent, #2563eb);
  color: #ffffff !important;
}

.slides-btn.is-primary:hover {
  filter: brightness(1.08);
}

html[data-theme="dark"] .slides-deck-card {
  background: rgba(30, 41, 59, 0.55);
  border-color: rgba(148, 163, 184, 0.22);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
}

html[data-theme="dark"] .slides-badge {
  background: rgba(15, 23, 42, 0.72);
  border-color: rgba(148, 163, 184, 0.28);
}

html[data-theme="dark"] .slides-btn:not(.is-primary) {
  background: rgba(15, 23, 42, 0.72);
  border-color: rgba(148, 163, 184, 0.3);
}
</style>
