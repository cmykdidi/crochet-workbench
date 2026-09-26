# 钩织手作工作台

一个纯前端的个人钩织管理工具，包含：作品档案库、针法库、图解设计区、线材&工具库存、钩织计算器。

- 所有数据保存在**浏览器本地**（IndexedDB），不上传任何服务器。
- 支持 JSON 全量备份 / 导入，方便换设备或换网址时迁移。
- 文字识别（OCR）依赖浏览器内 Tesseract.js（首次使用会从 CDN 加载中文包，约 15MB）。

## 部署
本仓库是静态站点，可直接托管到 GitHub Pages / Vercel / Cloudflare Pages 等任意静态平台。
详见同目录的《GitHub 零基础部署指南》。

## 目录
- `index.html` 入口
- `styles.css` 样式
- `db.js` 本地数据库（IndexedDB）
- `app.js` 主逻辑
- `calc.js` 计算器
- `assistant.js` 钩织助理
- `ocr.js` 文字识别
