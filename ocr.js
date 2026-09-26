/* ===== 钩织手作工作台 · 图片转文字（OCR） =====
 * 基于 Tesseract.js 浏览器内离线识别，无需后端。
 * Tesseract 脚本与语言包按需从 CDN 懒加载，不拖慢首屏。
 */
window.OCR = (function () {
  let tesseractLoading = null;

  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (tesseractLoading) return tesseractLoading;
    tesseractLoading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
      s.crossOrigin = 'anonymous';
      s.onload = () => resolve(window.Tesseract);
      s.onerror = () => reject(new Error('OCR 引擎加载失败，请检查网络连接后重试'));
      document.head.appendChild(s);
    });
    return tesseractLoading;
  }

  async function recognize(img, lang, onProgress) {
    const T = await loadTesseract();
    const res = await T.recognize(img, lang, {
      logger: (m) => {
        if (m.status === 'recognizing text' && onProgress) onProgress(m.progress);
      },
    });
    return res.data.text || '';
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }
  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
  }

  function open(textareaId) {
    const overlay = document.createElement('div');
    overlay.className = 'ocr-overlay';
    overlay.innerHTML = `
      <div class="ocr-card">
        <div class="ocr-head">
          <span>📷 图片转文字（OCR）</span>
          <button class="icon-btn" type="button" id="ocr-x">✕</button>
        </div>
        <p class="ocr-hint">上传从网上下载的钩织图解图片，自动识别其中的文字说明（如“第1圈：锁针6”）。识别结果可编辑后再插入步骤。</p>
        <div class="ocr-drop" id="ocr-drop">
          <input type="file" id="ocr-file" accept="image/*" hidden>
          <button class="btn ghost" type="button" id="ocr-pick">选择图片 / 也可直接粘贴(Ctrl+V)</button>
          <div class="ocr-preview" id="ocr-preview" hidden></div>
        </div>
        <div class="ocr-opt">
          <label><input type="radio" name="ocr-lang" value="chi_sim+eng" checked> 中文优先</label>
          <label><input type="radio" name="ocr-lang" value="eng"> 仅英文/数字</label>
        </div>
        <div class="ocr-progress" id="ocr-progress" hidden>
          <div class="ocr-bar"><div class="ocr-bar-in" id="ocr-bar-in"></div></div>
          <span id="ocr-status">准备中…</span>
        </div>
        <textarea class="ocr-result" id="ocr-result" placeholder="识别结果会显示在这里，可直接修改…" hidden></textarea>
        <div class="ocr-foot">
          <button class="btn sage" id="ocr-run" disabled>开始识别</button>
          <button class="btn primary" id="ocr-insert" disabled>插入到步骤</button>
          <button class="btn butter" id="ocr-copy" disabled>复制</button>
          <button class="btn ghost" id="ocr-clear" disabled>清空</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    const $ = (id) => overlay.querySelector('#' + id);
    const fileInput = $('ocr-file');
    const preview = $('ocr-preview');
    const runBtn = $('ocr-run');
    const insertBtn = $('ocr-insert');
    const copyBtn = $('ocr-copy');
    const clearBtn = $('ocr-clear');
    const result = $('ocr-result');
    const progress = $('ocr-progress');
    const barIn = $('ocr-bar-in');
    const status = $('ocr-status');
    let imageData = null;

    function close() { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); }
    $('ocr-x').onclick = close;
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

    function setImage(file) {
      if (!file || !file.type.startsWith('image/')) return;
      if (imageData && imageData.url) URL.revokeObjectURL(imageData.url);
      const url = URL.createObjectURL(file);
      imageData = { url, file };
      preview.hidden = false;
      preview.innerHTML = `<img src="${url}" alt="图解预览">`;
      runBtn.disabled = false;
      result.hidden = true; result.value = '';
      insertBtn.disabled = copyBtn.disabled = clearBtn.disabled = true;
    }

    $('ocr-pick').onclick = () => fileInput.click();
    fileInput.onchange = (e) => setImage(e.target.files && e.target.files[0]);

    // 粘贴图片
    overlay.addEventListener('paste', (e) => {
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (const it of items) {
        if (it.type.startsWith('image/')) { setImage(it.getAsFile()); break; }
      }
    });

    runBtn.onclick = async () => {
      if (!imageData) return;
      const lang = overlay.querySelector('input[name="ocr-lang"]:checked').value;
      runBtn.disabled = true; clearBtn.disabled = true;
      progress.hidden = false; barIn.style.width = '0%'; status.textContent = '加载识别引擎…';
      try {
        const text = await recognize(imageData.url, lang, (p) => {
          barIn.style.width = Math.round(p * 100) + '%';
          status.textContent = '识别中… ' + Math.round(p * 100) + '%';
        });
        result.value = text.trim();
        result.hidden = false;
        barIn.style.width = '100%';
        status.textContent = '完成！可修改后插入。';
        insertBtn.disabled = !text.trim();
        copyBtn.disabled = !text.trim();
        clearBtn.disabled = false;
      } catch (err) {
        status.textContent = '识别失败：' + (err && err.message ? err.message : '未知错误');
      } finally {
        runBtn.disabled = false;
      }
    };

    insertBtn.onclick = () => {
      const ta = document.getElementById(textareaId);
      if (!ta) return;
      const cur = ta.value;
      const add = result.value.trim();
      if (!add) return;
      ta.value = cur ? cur + '\n' + add : add;
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      close();
    };

    copyBtn.onclick = () => {
      if (!result.value.trim()) return;
      copyText(result.value);
      status.textContent = '已复制到剪贴板';
    };

    clearBtn.onclick = () => {
      result.value = ''; result.hidden = true;
      insertBtn.disabled = copyBtn.disabled = true;
      if (imageData && imageData.url) URL.revokeObjectURL(imageData.url);
      imageData = null;
      preview.hidden = true; preview.innerHTML = '';
      fileInput.value = '';
      runBtn.disabled = true;
      progress.hidden = true; barIn.style.width = '0%';
      status.textContent = '准备中…';
    };
  }

  return { open };
})();
