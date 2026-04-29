# Tab Out UI 优化计划

## 问题分析

1. **鼠标移入缩略图显示问题**：当前 tooltip 固定在底部，可能超出视口，缺少边界检测
2. **组内列表项不够紧凑**：列表项间距和内边距可以进一步优化

## 优化方案

### 1. 缩略图 Tooltip 优化

- 添加智能位置检测（检测是否超出视口顶部，超出则显示在下方）
- 优化动画过渡效果
- 调整 tooltip 尺寸，使其更合理

### 2. 列表紧凑性优化

- 减小 `.small-thumbnails-list` 的间距
- 调整 `.small-thumbnail-tab` 的内边距
- 优化其他相关组件的间距

## 修改文件

只修改 `extension/style.css` 文件，无需改动其他代码。

## 具体修改

### Tooltip 优化
- 重构 `.thumbnail-tooltip` 样式
- 添加顶部/底部智能切换逻辑的样式支持
- 优化过渡动画

### 列表紧凑性优化
- 调整 `.small-thumbnails-list` 的 `gap`
- 调整 `.small-thumbnail-tab` 的 `padding`
- 优化其他相关间距
