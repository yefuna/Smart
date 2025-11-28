// generate-zip.mjs
import fs from 'fs/promises';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import https from 'https';
import { pipeline } from 'stream/promises';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// =============== 原始代码（你的 App.js） ===============
const appCode = String.raw`
import React, { useState, useEffect, useRef } from 'react';
const App = () => {
  // ...（你提供的完整代码）...
};
export default App;
`;

// =============== 提取所有 funaye.com 图片 URL ===============
const imageUrlRegex = /http:\/\/funaye\.com\/[^\s"')]+/g;
const imageUrls = [...new Set([...appCode.matchAll(imageUrlRegex)].map(m => m[0]))];

console.log(`🔍 找到 ${imageUrls.length} 个唯一图片 URL`);

// =============== 下载图片并转为 Base64 ===============
async function fetchImageAsBase64(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { timeout: 10000 }, (res) => {
      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        const buffer = Buffer.concat(chunks);
        const mime = res.headers['content-type'] || 'image/png';
        resolve(`${mime};base64,${buffer.toString('base64')}`);
      });
    }).on('error', reject).on('timeout', () => {
      req.destroy();
      reject(new Error('Timeout'));
    });
  });
}

const base64Map = new Map();
for (const url of imageUrls) {
  try {
    const b64 = await fetchImageAsBase64(url);
    base64Map.set(url, b64);
    console.log(`✅ 已处理: ${url}`);
  } catch (err) {
    console.warn(`⚠️ 跳过失败图片: ${url} (${err.message})`);
    // 使用 1x1 透明 PNG 占位
    base64Map.set(url, 'image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==');
  }
}

// =============== 替换代码中的图片 URL 为 Base64 ===============
let finalAppCode = appCode;
for (const [url, b64] of base64Map) {
  // 转义正则特殊字符
  const escapedUrl = url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  finalAppCode = finalAppCode.replace(new RegExp(escapedUrl, 'g'), b64);
}

// =============== 生成项目文件 ===============
const projectName = 'sha-ma-te-game';
const projectPath = path.join(__dirname, projectName);

await fs.mkdir(projectPath, { recursive: true });

const files = {
  'package.json': JSON.stringify({
    "name": "sha-ma-te-game",
    "private": true,
    "version": "1.0.0",
    "type": "module",
    "scripts": {
      "dev": "vite",
      "build": "vite build",
      "preview": "vite preview"
    },
    "dependencies": {
      "react": "^18.2.0",
      "react-dom": "^18.2.0"
    },
    "devDependencies": {
      "@vitejs/plugin-react": "^4.2.1",
      "autoprefixer": "^10.4.16",
      "postcss": "^8.4.32",
      "tailwindcss": "^3.3.6",
      "vite": "^5.0.8"
    }
  }, null, 2),
  
  'vite.config.js': `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: '/${projectName}/', // 适配 GitHub Pages
  build: {
    outDir: 'dist'
  }
});`,

  'index.html': `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/svg+xml" href="/vite.svg" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>杀马特对战！</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>`,

  'src/main.jsx': `import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);`,

  'src/App.jsx': finalAppCode,

  'src/index.css': `@tailwind base;
@tailwind components;
@tailwind utilities;
@layer utilities {
  .animate-spin-slow {
    animation: spin 3s linear infinite;
  }
  .animate-pulse-slow {
    animation: pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
  }
}`,

  'postcss.config.js': `export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
}`,

  'tailwind.config.js': `export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {},
  },
  plugins: [],
}`
};

// 创建 src 目录
await fs.mkdir(path.join(projectPath, 'src'), { recursive: true });

// 写入所有文件
for (const [relPath, content] of Object.entries(files)) {
  await fs.writeFile(path.join(projectPath, relPath), content);
  console.log(`📄 已生成: ${relPath}`);
}

// =============== 生成 ZIP 文件 ===============
const JSZip = (await import('https://esm.sh/jszip@3.10.1')).default;
const glob = (await import('https://esm.sh/glob@10.3.10')).default;

const zip = new JSZip();
const allFiles = glob.sync('**/*', { cwd: projectPath, nodir: true, dot: true });
for (const file of allFiles) {
  const data = await fs.readFile(path.join(projectPath, file));
  zip.file(file, data);
}

const zipBuffer = await zip.generateAsync({ type: 'nodebuffer' });
await fs.writeFile(path.join(__dirname, `${projectName}.zip`), zipBuffer);

console.log(`\n🎉 完成！项目 ZIP 已生成: ${projectName}.zip`);
console.log(`\n下一步：`);
console.log(`1. 解压 ${projectName}.zip`);
console.log(`2. 进入文件夹运行：npm install && npm run build`);
console.log(`3. 将 dist/ 文件夹上传到 GitHub Pages`);
