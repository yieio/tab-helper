
# Tab Out 功能升级实现计划

## 概述
实现需求文档中的需求1和需求2：
- **需求1**: 页面状态快照与摘要提取
- **需求2**: 基于闲置时间的视觉老化

---

## 实现步骤

### 1. 更新 `manifest.json`
- 添加 `content_script` 配置（注入到所有页面）
- 确保 `activeTab`、`tabs`、`storage`、`tabGroups`、`&lt;all_urls&gt;` 权限已声明
- 确保 `unlimitedStorage` 权限已声明（用于存储缩略图）

### 2. 创建 `content.js` (新文件)
- 监听页面加载完成事件
- 监听用户交互：`scroll`、`click`、`keyup` 事件
- 实现 **1秒防抖** 逻辑
- 防抖结束后提取页面摘要：
  - 优先使用 `meta[name="description"]` 的 content
  - 否则使用页面的 `h1` 文本
  - 否则使用空字符串
- 向后台发送消息，包含 tabId、url、title、summary，请求截图
- 使用 `chrome.runtime.sendMessage` 通信

### 3. 更新 `background.js`
- 保持原有的 badge 计数功能
- 添加消息监听器，处理来自 `content.js` 的截图请求
- 调用 `chrome.tabs.captureVisibleTab` 截取缩略图
  - format: `jpeg`
  - quality: `15`
- 将数据保存到 `chrome.storage.local`：
  ```javascript
  {
    tabId: {
      tabId,
      url,
      title,
      summary,
      thumbnail,
      lastInactiveTime: Date.now()
    }
  }
  ```
- 添加 `chrome.tabs.onActivated` 监听器：
  - 当标签失去焦点时，更新它的 `lastInactiveTime`
- 添加 `chrome.tabs.onRemoved` 监听器：
  - 当标签关闭时，清理对应的存储数据

### 4. 更新 `app.js`
- 修改 `fetchOpenTabs` 函数，同时从存储中获取 tab 元数据
- 添加计算老化级别的函数：
  - 活跃 ( &lt;2小时 )
  - 初级老化 (2-24小时)
  - 深度老化 ( &gt;24小时 )
- 修改 `renderDomainCard` 或 `renderDeferredItem` 来渲染新的 tab 卡片样式：
  - 显示缩略图
  - 显示摘要
  - 根据老化级别应用不同的 CSS 类
  - 显示闲置时间标签（左上角）
- 更新事件处理，点击 tab 可跳转到对应标签

### 5. 更新 `style.css`
- 添加老化级别的样式：
  - `.aging-level-0`: 正常显示
  - `.aging-level-1`: 透明度 0.85，轻微灰色滤镜
  - `.aging-level-2`: 缩小到 0.95，明显黑白滤镜，悬停恢复彩色
- 新的 tab 卡片样式（缩略图 + 摘要）
- 右上角关闭按钮样式
- 左上角时间标签样式

### 6. 更新 `index.html`
- 确保所有新元素有对应的容器（如果需要）

---

## 技术细节

### 数据结构
```javascript
// chrome.storage.local 中存储的 tab 元数据
{
  "tabMeta_123": {  // 123 是 tabId
    tabId: 123,
    url: "https://github.com/...",
    title: "Tab Out",
    summary: "Manage chrome tabs...",
    thumbnail: "data:image/jpeg;base64,...",
    lastInactiveTime: 1713000000000
  }
}
```

### 防抖实现
```javascript
let debounceTimer = null;
const DEBOUNCE_DELAY = 1000;

function debounce(func) {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(func, DEBOUNCE_DELAY);
}
```

### 老化级别判断
```javascript
const now = Date.now();
const inactiveDuration = now - tabMeta.lastInactiveTime;
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

if (inactiveDuration &lt; 2 * HOUR) return 0;      // 活跃
if (inactiveDuration &lt; DAY) return 1;           // 初级老化
return 2;                                       // 深度老化
```
