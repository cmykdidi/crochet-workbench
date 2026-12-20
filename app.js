/* ===== 钩织手作工作台 · 主逻辑 ===== */
(function () {
  const STATUSES = ['待开工', '进行中', '半成品', '已完成'];
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => (s == null ? '' : String(s)).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtDate = (d) => d ? String(d).slice(0, 10) : '—';
  const now = () => Date.now();

  const state = {
    page: 'archive',
    filter: '全部',
    projects: [], stitches: [], diagrams: [], pixels: [], yarns: [], tools: [], drafts: [],
    activeDiagram: null, // 当前编辑的图解对象（未保存）
    selectedSym: 'X',
    symMode: 'text', // 图解符号显示模式：text=文字符号 glyph=图形符号（数据始终存文字符号）
    annotMode: false,
    pixelColor: 0,       // 像素图解当前选中的颜色索引
    pixelEraser: false,  // 像素图解橡皮擦模式
    pixelPainting: false, // 是否正在拖拽涂色
    diagramView: 'grid'  // 图解编辑视图：grid=格子 / step=文字步骤
  };

  /* ===== 文字步骤解析：R1: 12X / (X,V)*6 等常见记法 ===== */
  const STEP_SYMS = ['BLO','FLO','NX','NT','NF','WX','WT','CH','SL','TV','TA','TW','TM','FV','FA','FW','FM','EV','EA','EW','EM','X','V','A','W','M','T','F','E','K','G','Q','N'];
  const CN_SYM = { '短针':'X','加针':'V','减针':'A','锁针':'CH','辫子针':'CH','引拔针':'SL','引拔':'SL','中长针':'T','长针':'F','长长针':'E','空针':'K','枣形针':'G','爆米花针':'Q','内钩短针':'NX','外钩短针':'WX' };
  const SYM_COLOR = {
    X:'#D9BFA8', V:'#C98B8B', A:'#93A99A', W:'#B7A4C4', M:'#CBB99D',
    T:'#DFC6A4', TV:'#C6A0A0', TA:'#8FA79A', TW:'#AC9CBE', TM:'#BFB298',
    F:'#D2B79A', FV:'#C09292', FA:'#87A092', FW:'#A996B8', FM:'#B9A98D',
    E:'#C9AE96', EV:'#B98B8B', EA:'#809A8D', EW:'#9E8FB2', EM:'#AD9D82',
    CH:'#D8CBB4', SL:'#B6A9A0', K:'#EDE6DA', BLO:'#C6B5A6', FLO:'#C6B5A6',
    G:'#C4A9BE', Q:'#C8A0A0', N:'#BFC7B2', NX:'#AFAF9B', NT:'#C7B49B', NF:'#C2A6A0',
    WX:'#9FB0A6', WT:'#B8CBAE'
  };
  function symColor(sym) {
    if (SYM_COLOR[sym]) return SYM_COLOR[sym];
    for (const k in SYM_COLOR) if (sym && sym.indexOf(k) === 0) return SYM_COLOR[k];
    return '#C9BBA9';
  }
  function expandStitches(src) {
    let s = String(src || '')
      .replace(/[（]/g, '(').replace(/[）]/g, ')')
      .replace(/[×✕]/g, '*').replace(/[，,、+＋]/g, ' ')
      .replace(/重复\s*(\d+)\s*次/g, '*$1')
      .replace(/\)\s*[xX]\s*(\d+)/g, ')*$1');
    let i = 0;
    const skip = () => { while (i < s.length && /[\s]/.test(s[i])) i++; };
    const repeatAfter = () => {
      if (s[i] === '*') { i++; let d = ''; while (i < s.length && /\d/.test(s[i])) { d += s[i]; i++; } return d ? Math.min(500, parseInt(d, 10)) : 1; }
      return 1;
    };
    const parse = () => {
      const out = [];
      while (i < s.length) {
        skip();
        if (i >= s.length) break;
        if (s[i] === ')') { i++; break; }
        if (s[i] === '(') {
          i++;
          const inner = parse();
          const rep = repeatAfter();
          for (let k = 0; k < rep; k++) out.push(...inner);
          continue;
        }
        let num = '';
        while (i < s.length && /\d/.test(s[i])) { num += s[i]; i++; }
        let tok = null;
        for (const cn in CN_SYM) { if (s.startsWith(cn, i)) { tok = CN_SYM[cn]; i += cn.length; break; } }
        // 符号大小写互通：x/X、ch/CH、fv/FV… 统一识别为标准大写
        if (!tok) {
          const up = s.slice(i).toUpperCase();
          for (const t of STEP_SYMS) { if (up.startsWith(t)) { tok = t; i += t.length; break; } }
        }
        if (tok) {
          const rep = repeatAfter();
          const n = Math.min(500, (num ? parseInt(num, 10) : 1) * rep);
          for (let k = 0; k < n; k++) out.push(tok);
        } else { i++; }
      }
      return out;
    };
    return parse();
  }
  function parseStepText(text) {
    const rounds = [];
    String(text || '').split(/\r?\n/).forEach(line => {
      let s = line.trim().replace(/\/\/.*$/, '').replace(/#.*$/, '').trim();
      if (!s) return;
      let label = 0, body = s, m, rangeEnd = null;
      // 范围写法：R3-R5 / R3～R5 / 第3-5圈 / 3~5: 18X —— 表示这些圈都用同一行针法
      if ((m = s.match(/^(?:R|r|第)?\s*(\d+)\s*(?:圈|行)?\s*[-–—~～]\s*(?:R|r|第)?\s*(\d+)\s*(?:圈|行)?\s*[:：.、]\s*(.*)$/))) {
        label = +m[1]; rangeEnd = +m[2]; body = m[3];
      }
      else if ((m = s.match(/^(?:R|r|第)?\s*(\d+)\s*(?:圈|行)?\s*[:：.、]\s*(.*)$/))) { label = +m[1]; body = m[2]; }
      else if ((m = s.match(/^(?:R|r|第|圈|行)\s*(\d+)\s*(?:圈|行)?\s*[:：.、]?\s*(.+)$/))) { label = +m[1]; body = m[2]; }
      const sts = expandStitches(body);
      if (sts.length) {
        if (rangeEnd && rangeEnd > label) {
          const count = Math.min(200, rangeEnd - label + 1);
          for (let k = 0; k < count; k++) rounds.push({ label: label + k, stitches: sts.slice() });
        } else {
          rounds.push({ label: label || rounds.length + 1, stitches: sts });
        }
      }
    });
    rounds.forEach((r, i) => { if (!r.label) r.label = i + 1; });
    return rounds;
  }
  function roundsToCells(rounds) {
    const cols = Math.max(1, ...rounds.map(r => r.stitches.length));
    const rows = Math.max(1, rounds.length);
    return { rows, cols, cells: Array.from({ length: rows }, (_, i) => {
      const arr = Array(cols).fill('');
      const sts = rounds[i] ? rounds[i].stitches : [];
      sts.forEach((s, j) => { arr[j] = s; });
      return arr;
    }) };
  }
  function encodeStitches(sts) {
    if (sts.every(s => s === sts[0])) return `${sts.length}${sts[0]}`;
    for (let p = 2; p <= 4; p++) {
      if (sts.length >= p * 2 && sts.length % p === 0) {
        let ok = true;
        for (let k = 0; k < sts.length; k++) if (sts[k] !== sts[k % p]) { ok = false; break; }
        if (ok) return `(${sts.slice(0, p).join(',')})*${sts.length / p}`;
      }
    }
    const out = []; let i = 0;
    while (i < sts.length) {
      let j = i; while (j < sts.length && sts[j] === sts[i]) j++;
      out.push(j - i > 1 ? `${j - i}${sts[i]}` : sts[i]);
      i = j;
    }
    return out.join(' ');
  }
  function cellsToStepText(dd) {
    return (dd.cells || []).map((row, i) => {
      const sts = (row || []).filter(Boolean);
      return `R${i + 1}：${sts.length ? encodeStitches(sts) : ''}`;
    }).join('\n');
  }

  /* ===== 针数换算：加针 V 系=2针、三加针 W 系=3针，其余(含减针)=1针 ===== */
  const STITCH_GAIN = { V:2, TV:2, FV:2, EV:2, W:3, TW:3, FW:3, EW:3 };
  function rowStitchCount(symbols) {
    return (symbols || []).reduce((n, s) => n + (STITCH_GAIN[s] || 1), 0);
  }
  function expandRowToStitches(symbols) {
    const out = [];
    (symbols || []).forEach(s => { const n = STITCH_GAIN[s] || 1; for (let k = 0; k < n; k++) out.push(s); });
    return out;
  }

  /* ---------- 通用 UI ---------- */
  let toastTimer;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 2200);
  }
  function openModal(html, wide) {
    const mask = $('#modal-mask'), m = $('#modal');
    m.className = 'modal' + (wide ? ' wide' : '');
    m.innerHTML = html;
    mask.hidden = false;
  }
  function closeModal() {
    $('#modal-mask').hidden = true; $('#modal').innerHTML = '';
    if (typeof pixelImportPasteHandler !== 'undefined' && pixelImportPasteHandler) {
      document.removeEventListener('paste', pixelImportPasteHandler);
      pixelImportPasteHandler = null;
    }
    if (typeof diagramStopHandler !== 'undefined' && diagramStopHandler) {
      document.removeEventListener('mouseup', diagramStopHandler);
      document.removeEventListener('mouseleave', diagramStopHandler);
      diagramStopHandler = null;
    }
    if (typeof diagramKeyHandler !== 'undefined' && diagramKeyHandler) {
      document.removeEventListener('keydown', diagramKeyHandler);
      diagramKeyHandler = null;
    }
    if (typeof p3dRaf !== 'undefined' && p3dRaf) { cancelAnimationFrame(p3dRaf); p3dRaf = null; }
    if (typeof p3dMoveHandler !== 'undefined' && p3dMoveHandler) { window.removeEventListener('mousemove', p3dMoveHandler); p3dMoveHandler = null; }
    if (typeof p3dUpHandler !== 'undefined' && p3dUpHandler) { window.removeEventListener('mouseup', p3dUpHandler); p3dUpHandler = null; }
  }
  $('#modal-mask').addEventListener('click', (e) => { if (e.target.id === 'modal-mask') closeModal(); });

  async function refreshAll() {
    [state.projects, state.stitches, state.diagrams, state.pixels, state.yarns, state.tools, state.drafts] =
      await Promise.all([
        DB.getAll('projects'), DB.getAll('stitches'), DB.getAll('diagrams'), DB.getAll('pixels'),
        DB.getAll('yarns'), DB.getAll('tools'), DB.getAll('calcDrafts')
      ]);
    state.projects.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    state.stitches.sort((a, b) => (a.symbol || '').localeCompare(b.symbol || ''));
  }

  /* ---------- 路由 ---------- */
  function go(page) {
    state.page = page;
    $$('.nav-item').forEach(n => n.classList.toggle('active', n.dataset.page === page));
    const c = $('#content');
    if (page === 'archive') renderArchive(c);
    else if (page === 'stitches') renderStitches(c);
    else if (page === 'diagram') renderDiagram(c);
    else if (page === 'pixel') renderPixels(c);
    else if (page === 'inventory') renderInventory(c);
    else if (page === 'calc') renderCalc(c);
    else if (page === 'guide') renderGuide(c);
    window.scrollTo(0, 0);
  }
  $$('.nav-item').forEach(n => n.addEventListener('click', () => go(n.dataset.page)));

  /* ================= 页面1：作品档案库 ================= */
  async function renderArchive(c) {
    const list = state.projects.filter(p => state.filter === '全部' || p.status === state.filter);
    const chips = ['全部', ...STATUSES].map(s =>
      `<button class="chip ${state.filter === s ? 'active' : ''}" data-filter="${s}">${s}</button>`).join('');
    let body;
    if (state.projects.length === 0) {
      body = `<div class="empty"><span class="em">🧶</span>还没有作品，点击右上角「＋ 新建作品」开始记录你的第一件手作吧！</div>`;
    } else if (list.length === 0) {
      body = `<div class="empty"><span class="em">🔍</span>当前筛选「${state.filter}」下没有作品。</div>`;
    } else {
      body = `<div class="grid cols-auto">` + list.map(projCard).join('') + `</div>`;
    }
    c.innerHTML = `
      <div class="page-head">
        <div><h1>作品档案库</h1><div class="page-sub">共 ${state.projects.length} 件作品 · 点击卡片查看完整档案</div></div>
        <button class="btn primary" id="btn-new-proj">＋ 新建作品</button>
      </div>
      <div class="filter-bar">${chips}</div>
      ${body}`;
    $('#btn-new-proj').onclick = () => openProjectForm();
    $$('[data-filter]').forEach(ch => ch.onclick = () => { state.filter = ch.dataset.filter; renderArchive(c); });
    $$('.proj-card').forEach(card => {
      card.onclick = (e) => {
        if (e.target.closest('[data-act]')) return;
        openProjectDetail(card.dataset.id);
      };
    });
  }

  function projCard(p) {
    const pct = p.progressTotal ? Math.min(100, Math.round((p.progressCurrent || 0) / p.progressTotal * 100)) : 0;
    const thumb = p.photo
      ? `<div class="proj-thumb"><img src="${esc(p.photo)}" alt=""></div>`
      : `<div class="proj-thumb">🧶</div>`;
    return `<div class="card click proj-card" data-id="${p.id}">
      ${thumb}
      <div><span class="status-chip status-${p.status}">${p.status}</span></div>
      <h3 class="proj-title">${esc(p.name)}</h3>
      <div class="proj-meta"><span>📅 ${fmtDate(p.startDate)}</span><span>🧵 ${esc(p.yarnModel || '—')}</span><span>🪡 ${esc(p.hookSize || '—')}</span></div>
      <div class="proj-bar-row"><span>进度 ${p.progressCurrent || 0}/${p.progressTotal || '?'} ${p.progressUnit || '圈'}</span><span>${pct}%</span></div>
      <div class="proj-progress"><i style="width:${pct}%"></i></div>
    </div>`;
  }

  /* ---- 新建 / 编辑作品 ---- */
  async function openProjectForm(id) {
    const p = id ? state.projects.find(x => x.id === id) : null;
    const stitchOpts = state.stitches.map(s =>
      `<span class="stitch-tag ${p && (p.stitchIds || []).includes(s.id) ? 'sel' : ''}" data-sid="${s.id}">
        <span class="sym">${esc(s.symbol)}</span>${esc(s.name)}</span>`).join('') || '<span class="hint">针法库为空，请先到「针法库」添加</span>';
    const yarnOpts = state.yarns.map(y => `<option value="${y.id}" ${p && p.yarnId === y.id ? 'selected' : ''}>${esc(y.name)} ${esc(y.colorNo || '')}</option>`).join('');
    const toolOpts = state.tools.filter(t => t.type === '钩针').map(t => `<option value="${t.id}" ${p && p.toolId === t.id ? 'selected' : ''}>${esc(t.size || t.name)}</option>`).join('');
    const diagramOpts = state.diagrams.map(d => `<option value="${d.id}" ${p && p.diagramId === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
    const v = (k) => p ? esc(p[k] || '') : '';
    let selStitches = new Set(p ? (p.stitchIds || []) : []);
    // 其他辅助工具（选项模式）
    const OTHER_TOOLS = ['记号扣','缝合针','热熔胶','打火机','剪刀','行圈计数器','软尺','珠针','穿线器','定型板','钩针收纳包','绕线器','安全眼鼻','填充棉'];
    const otherToolOpts = OTHER_TOOLS.map(x => `<span class="ot-tag" data-tool="${x}">${x}</span>`).join('');
    const otherToolsState = () => {
      const sel = [];
      $$('#f-other .ot-tag').forEach(t => { if (t.classList.contains('sel')) sel.push(t.dataset.tool); });
      const custom = $('#f-otherCustom').value.trim().split(/[、,，\s]+/).filter(Boolean);
      return [...sel, ...custom].join('、');
    };
    const setOtherTools = (str) => {
      const arr = (str || '').split(/[、,，\s]+/).filter(Boolean);
      const preset = new Set(OTHER_TOOLS);
      const custom = []; const sel = new Set();
      arr.forEach(x => { if (preset.has(x)) sel.add(x); else custom.push(x); });
      $$('#f-other .ot-tag').forEach(t => t.classList.toggle('sel', sel.has(t.dataset.tool)));
      const cu = $('#f-otherCustom'); if (cu) cu.value = custom.join('、');
    };
    openModal(`
      <div class="modal-head"><h2>${p ? '编辑作品' : '新建作品'}</h2><button class="icon-btn" onclick="closeModal()">✕</button></div>
      <div class="form-grid">
        <div class="section-title">基础信息</div>
        <div class="field"><label>作品名称</label><input type="text" id="f-name" value="${v('name')}" placeholder="例如：云朵小熊玩偶"></div>
        <div class="field has-paste"><label>成品照片</label><input type="file" id="f-photo" accept="image/*"><div class="hint">可选，建议正方形或 4:3；也可在框内直接 Ctrl+V 粘贴</div><div class="img-preview" id="f-photo-prev" hidden></div></div>
        <div class="row3">
          <div class="field"><label>开工日期</label><input type="date" id="f-start" value="${v('startDate')}"></div>
          <div class="field"><label>完成日期</label><input type="date" id="f-end" value="${v('endDate')}"></div>
          <div class="field"><label>状态</label><select id="f-status">${STATUSES.map(s => `<option ${p && p.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
        </div>
        <div class="field"><label>成品尺寸</label><input type="text" id="f-size" value="${v('size')}" placeholder="例如：高 18cm"></div>

        <div class="section-title">材料工具</div>
        <div class="row3">
          <div class="field"><label>线材（库内）</label><select id="f-yarn"><option value="">— 手动填写 —</option>${yarnOpts}</select></div>
          <div class="field"><label>线材型号</label><input type="text" id="f-yarnModel" value="${v('yarnModel')}"></div>
          <div class="field"><label>色号</label><input type="text" id="f-colorNo" value="${v('colorNo')}"></div>
        </div>
        <div class="row2">
          <div class="field"><label>使用用量</label><input type="text" id="f-yarnUsage" value="${v('yarnUsage')}" placeholder="例如：2团 / 50g"></div>
          <div class="field"><label>钩针（库内）</label><select id="f-tool"><option value="">— 手动填写 —</option>${toolOpts}</select></div>
        </div>
        <div class="field"><label>钩针型号</label><input type="text" id="f-hookSize" value="${v('hookSize')}" placeholder="例如：2.5mm"></div>
        <div class="field"><label>其他辅助工具（可多选）</label>
          <div class="stitch-tags" id="f-other">${otherToolOpts}</div>
          <input type="text" id="f-otherCustom" placeholder="以上未包含的，可在此补充（用、或空格分隔）">
        </div>

        <div class="section-title">本作品钩织方法</div>
        <div class="field"><label>引用针法库（点击查看释义）</label><div class="stitch-tags" id="f-stitches">${stitchOpts}</div></div>
        <div class="field"><div class="label-row"><label>钩织步骤记录（可标注原版/自己的改动）</label><button type="button" class="mini-btn" onclick="OCR.open('f-steps')">📷 图片转文字</button></div><textarea id="f-steps" placeholder="R1：环起6X（回车自动续写 R2：）...">${v('stepsText')}</textarea></div>
        <div class="row2">
          <div class="field"><label>关联图解（库内图纸）</label><select id="f-diagram"><option value="">— 未关联 —</option>${diagramOpts}</select></div>
          <div class="field has-paste"><label>上传外部参考图解</label><input type="file" id="f-ext" accept="image/*"><div class="hint">可选；也可在框内直接 Ctrl+V 粘贴</div><div class="img-preview" id="f-ext-prev" hidden></div></div>
        </div>
        <div class="field"><label>图解批注笔记</label><textarea id="f-diagramNotes" placeholder="在参考图上的修改、重点…">${v('diagramNotes')}</textarea></div>
        <div class="field"><label>踩坑 & 难点备注</label><textarea id="f-pitfalls" placeholder="容易出错的圈数、经验总结…">${v('pitfalls')}</textarea></div>

        <div class="section-title">进度 & 灵感</div>
        <div class="row3">
          <div class="field"><label>当前进度</label><input type="number" id="f-pcur" value="${p ? (p.progressCurrent || 0) : 0}" min="0"></div>
          <div class="field"><label>总进度</label><input type="number" id="f-ptot" value="${p ? (p.progressTotal || 0) : 0}" min="0"></div>
          <div class="field"><label>单位</label><select id="f-punit">${['圈', '行'].map(u => `<option ${p && p.progressUnit === u ? 'selected' : ''}>${u}</option>`).join('')}</select></div>
        </div>
        <div class="field"><label>灵感来源</label><input type="text" id="f-insp" value="${v('inspiration')}" placeholder="教程链接、灵感图、想送的人…"></div>
      </div>
      <div class="modal-foot">
        ${p ? '<button class="btn danger" id="f-del">删除</button>' : ''}
        <button class="btn ghost" onclick="closeModal()">取消</button>
        <span class="draft-status" id="draft-status"></span>
        <button class="btn sage" id="f-draft" type="button">暂存草稿</button>
        <button class="btn primary" id="f-save">保存作品</button>
      </div>`, true);

    // 步骤记录：自动编号 R1 / R2 …
    const stepsTA = $('#f-steps');
    if (!stepsTA.value.trim()) {
      stepsTA.value = 'R1：';
      stepsTA.selectionStart = stepsTA.selectionEnd = stepsTA.value.length;
    }
    stepsTA.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey) return; // Shift+Enter 保留普通换行
      e.preventDefault();
      const ta = e.target;
      const val = ta.value;
      const pos = ta.selectionStart;
      const before = val.slice(0, pos);
      const after = val.slice(pos);
      if (!val.trim()) {
        ta.value = 'R1：';
        ta.selectionStart = ta.selectionEnd = ta.value.length;
        ta.dispatchEvent(new Event('input'));
        return;
      }
      let max = 0;
      val.split('\n').forEach((ln) => {
        const m = ln.match(/^R\s*(\d+)\s*[：:]/);
        if (m) max = Math.max(max, parseInt(m[1], 10));
      });
      const insert = '\nR' + (max + 1) + '：';
      ta.value = before + insert + after;
      const np = (before + insert).length;
      ta.selectionStart = ta.selectionEnd = np;
      ta.dispatchEvent(new Event('input'));
    });

    // 图片字段：文件选择 + 预览 + 整窗粘贴
    const imgState = { photo: p ? (p.photo || '') : '', ext: p ? (p.externalDiagram || '') : '' };
    const showPrev = (el, url) => { el.hidden = !url; el.innerHTML = url ? `<img src="${url}">` : ''; };
    let activeImgKey = 'photo'; // 记录最近聚焦的图片框，用于决定 Ctrl+V 贴到哪
    const bindImage = (inputId, prevId, key) => {
      const input = $('#' + inputId);
      const field = input.closest('.field');
      const prev = $('#' + prevId);
      if (imgState[key]) showPrev(prev, imgState[key]);
      field.addEventListener('focusin', () => { activeImgKey = key; });
      input.addEventListener('change', async () => {
        const f = input.files && input.files[0];
        if (!f) { imgState[key] = ''; showPrev(prev, ''); markDirty(); return; }
        imgState[key] = await fileToDataURL(input);
        showPrev(prev, imgState[key]); markDirty();
      });
    };
    bindImage('f-photo', 'f-photo-prev', 'photo');
    bindImage('f-ext', 'f-ext-prev', 'ext');

    // 草稿自动保存（防误丢）
    const draftId = p ? ('draft_edit_' + p.id) : 'draft_new';
    let userInteracted = false;        // 只有真正改动过，才允许覆盖已有草稿
    const statusEl = $('#draft-status');
    const setStatus = (txt) => { if (statusEl) statusEl.textContent = txt; };
    const collectDraft = () => ({
      id: draftId, kind: p ? 'edit' : 'new', projectId: p ? p.id : null,
      name: $('#f-name').value, startDate: $('#f-start').value, endDate: $('#f-end').value,
      status: $('#f-status').value, size: $('#f-size').value,
      yarnId: $('#f-yarn').value, yarnModel: $('#f-yarnModel').value, colorNo: $('#f-colorNo').value,
      yarnUsage: $('#f-yarnUsage').value, toolId: $('#f-tool').value, hookSize: $('#f-hookSize').value,
      otherTools: otherToolsState(), stitchIds: [...selStitches],
      stepsText: $('#f-steps').value, diagramId: $('#f-diagram').value,
      externalDiagram: imgState.ext, photo: imgState.photo,
      diagramNotes: $('#f-diagramNotes').value, pitfalls: $('#f-pitfalls').value,
      progressCurrent: (+$('#f-pcur').value) || 0, progressTotal: (+$('#f-ptot').value) || 0,
      progressUnit: $('#f-punit').value, inspiration: $('#f-insp').value, savedAt: Date.now()
    });
    let autosaveTimer = null;
    const updateDraft = async () => {
      if (!userInteracted) return;                       // 未改动不覆盖已有草稿
      const d = collectDraft();
      const empty = !d.name && !d.stepsText && !d.photo && !d.externalDiagram && !d.inspiration && !(d.stitchIds && d.stitchIds.length);
      if (empty) return;                                 // 完全空白不保存，避免把已有草稿覆盖成空
      try {
        await DB.put('drafts', d);
        setStatus('草稿已自动保存 ' + new Date().toLocaleTimeString('zh-CN', { hour12: false }));
      } catch (err) {
        console.error('草稿保存失败', err);
        setStatus('草稿保存失败：' + (err && err.message ? err.message : '未知错误'));
      }
    };
    const markDirty = () => {
      userInteracted = true;
      const b = $('#draft-banner'); if (b) b.remove();   // 一旦开始编辑，恢复提示即失效
      clearTimeout(autosaveTimer);
      autosaveTimer = setTimeout(updateDraft, 800);
    };
    const fgEl = $('#modal .form-grid');
    if (fgEl) { fgEl.addEventListener('input', markDirty); fgEl.addEventListener('change', markDirty); }
    // 整窗粘贴图片（Ctrl+V）：挂到每次重建的 fgEl 上，避免反复开关累积监听器
    if (fgEl) fgEl.addEventListener('paste', (e) => {
      if (document.querySelector('.ocr-overlay')) return; // OCR 浮层自行处理粘贴
      const items = e.clipboardData && e.clipboardData.items; if (!items) return;
      for (const it of items) {
        if (it.type.startsWith('image/')) {
          const file = it.getAsFile(); if (!file) return;
          const key = activeImgKey;
          const prev = key === 'photo' ? $('#f-photo-prev') : $('#f-ext-prev');
          const input = key === 'photo' ? $('#f-photo') : $('#f-ext');
          const r = new FileReader();
          r.onload = () => { imgState[key] = r.result; showPrev(prev, r.result); input.value = ''; markDirty(); toast(key === 'photo' ? '已粘贴成品照片' : '已粘贴参考图解'); };
          r.readAsDataURL(file); e.preventDefault(); return;
        }
      }
    });
    $('#f-draft').onclick = () => { userInteracted = true; updateDraft().then(() => toast('草稿已暂存')); };

    const restoreDraft = (d) => {
      $('#f-name').value = d.name || '';
      $('#f-start').value = d.startDate || '';
      $('#f-end').value = d.endDate || '';
      $('#f-status').value = d.status || '待开工';
      $('#f-size').value = d.size || '';
      $('#f-yarn').value = d.yarnId || '';
      $('#f-yarnModel').value = d.yarnModel || '';
      $('#f-colorNo').value = d.colorNo || '';
      $('#f-yarnUsage').value = d.yarnUsage || '';
      $('#f-tool').value = d.toolId || '';
      $('#f-hookSize').value = d.hookSize || '';
      setOtherTools(d.otherTools || '');
      selStitches.clear(); (d.stitchIds || []).forEach(id => selStitches.add(id));
      $$('#f-stitches .stitch-tag').forEach(t => t.classList.toggle('sel', selStitches.has(t.dataset.sid)));
      $('#f-steps').value = d.stepsText || '';
      if (!stepsTA.value.trim()) { stepsTA.value = 'R1：'; stepsTA.selectionStart = stepsTA.selectionEnd = stepsTA.value.length; }
      $('#f-diagram').value = d.diagramId || '';
      $('#f-diagramNotes').value = d.diagramNotes || '';
      $('#f-pitfalls').value = d.pitfalls || '';
      $('#f-pcur').value = d.progressCurrent || 0;
      $('#f-ptot').value = d.progressTotal || 0;
      $('#f-punit').value = d.progressUnit || '圈';
      $('#f-insp').value = d.inspiration || '';
      imgState.photo = d.photo || ''; imgState.ext = d.externalDiagram || '';
      showPrev($('#f-photo-prev'), imgState.photo); showPrev($('#f-ext-prev'), imgState.ext);
      const b = $('#draft-banner'); if (b && b.parentNode) b.parentNode.removeChild(b);
      userInteracted = false; setStatus('已恢复草稿，继续编辑会自动保存');
    };
    (async () => {
      const existing = await DB.get('drafts', draftId);
      if (!existing) return;
      const banner = document.createElement('div');
      banner.id = 'draft-banner';
      banner.className = 'draft-banner';
      const t = new Date(existing.savedAt).toLocaleString('zh-CN', { hour12: false });
      banner.innerHTML = `<span>📝 检测到未保存的草稿（${t}），是否恢复？</span>
        <div class="draft-btns"><button type="button" class="btn sage" id="draft-restore">恢复草稿</button><button type="button" class="btn ghost" id="draft-discard">放弃</button></div>`;
      if (fgEl) fgEl.insertBefore(banner, fgEl.firstChild);
      $('#draft-restore').onclick = () => restoreDraft(existing);
      $('#draft-discard').onclick = async () => { await DB.del('drafts', draftId); banner.remove(); userInteracted = false; setStatus(''); };
    })();

    // 针法多选
    $$('#f-stitches .stitch-tag').forEach(t => t.onclick = () => {
      const sid = t.dataset.sid;
      if (selStitches.has(sid)) { selStitches.delete(sid); t.classList.remove('sel'); }
      else { selStitches.add(sid); t.classList.add('sel'); }
      markDirty();
    });

    // 辅助工具多选 + 自定义补充
    $$('#f-other .ot-tag').forEach(t => t.onclick = () => { t.classList.toggle('sel'); markDirty(); });
    setOtherTools(p ? (p.otherTools || '') : '');

    $('#f-save').onclick = async () => {
      const name = $('#f-name').value.trim();
      if (!name) { toast('请填写作品名称'); return; }
      const photo = imgState.photo;
      const ext = imgState.ext;
      const yarnSel = $('#f-yarn').value;
      const yarn = state.yarns.find(y => y.id === yarnSel);
      const toolSel = $('#f-tool').value;
      const tool = state.tools.find(t => t.id === toolSel);
      const obj = {
        id: p ? p.id : DB.uid('pr'),
        name, photo: photo || (p ? p.photo : ''),
        startDate: $('#f-start').value, endDate: $('#f-end').value,
        status: $('#f-status').value, size: $('#f-size').value,
        yarnId: yarnSel || '', yarnModel: yarn ? yarn.name : $('#f-yarnModel').value,
        colorNo: yarn ? (yarn.colorNo || '') : $('#f-colorNo').value,
        yarnUsage: $('#f-yarnUsage').value,
        toolId: toolSel || '', hookSize: tool ? tool.size : $('#f-hookSize').value,
        otherTools: otherToolsState(),
        stitchIds: [...selStitches],
        stepsText: $('#f-steps').value,
        diagramId: $('#f-diagram').value || (p ? p.diagramId : ''),
        externalDiagram: ext || (p ? p.externalDiagram : ''),
        diagramNotes: $('#f-diagramNotes').value,
        pitfalls: $('#f-pitfalls').value,
        progressCurrent: +$('#f-pcur').value || 0,
        progressTotal: +$('#f-ptot').value || 0,
        progressUnit: $('#f-punit').value,
        inspiration: $('#f-insp').value,
        updatedAt: now()
      };
      if (!p) obj.createdAt = now();
      if (p) obj.markedRows = p.markedRows || [];
      await DB.put('projects', obj);
      await DB.del('drafts', draftId);
      await refreshAll(); closeModal(); renderArchive($('#content')); localStorage.setItem('hb_used_before', '1'); showSafetyBanner(); toast('已保存');
    };
    if (p) $('#f-del').onclick = () => confirmDelete('作品', p.name, async () => {
      await DB.del('projects', p.id); await DB.del('drafts', draftId); await refreshAll(); closeModal(); renderArchive($('#content')); toast('已删除');
    });
  }

  /* ---- 作品详情 ---- */
  async function openProjectDetail(id) {
    const p = state.projects.find(x => x.id === id); if (!p) return;
    const stitches = (p.stitchIds || []).map(sid => state.stitches.find(s => s.id === sid)).filter(Boolean);
    const diagram = state.diagrams.find(d => d.id === p.diagramId);
    const marked = p.markedRows || [];
    const pct = p.progressTotal ? Math.min(100, Math.round((p.progressCurrent || 0) / p.progressTotal * 100)) : 0;
    openModal(`
      <div class="modal-head"><h2>${esc(p.name)}</h2><button class="icon-btn" onclick="closeModal()">✕</button></div>
      <div style="display:flex;gap:14px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
        <span class="status-chip status-${p.status}">${p.status}</span>
        ${p.photo ? `<img src="${esc(p.photo)}" style="width:120px;height:120px;object-fit:cover;border-radius:14px">` : '<div style="font-size:40px">🧶</div>'}
      </div>

      <div class="detail-section">
        <h3>📋 基础信息</h3>
        <dl class="kv">
          <dt>开工</dt><dd>${fmtDate(p.startDate)}</dd>
          <dt>完成</dt><dd>${fmtDate(p.endDate)}</dd>
          <dt>尺寸</dt><dd>${esc(p.size) || '—'}</dd>
          <dt>线材</dt><dd>${esc(p.yarnModel) || '—'} ${esc(p.colorNo) ? '（色号 ' + esc(p.colorNo) + '）' : ''} · 用量 ${esc(p.yarnUsage) || '—'}</dd>
          <dt>钩针</dt><dd>${esc(p.hookSize) || '—'}</dd>
          <dt>辅助</dt><dd>${esc(p.otherTools) || '—'}</dd>
        </dl>
      </div>

      <div class="detail-section">
        <h3>🧷 本作品用到的针法</h3>
        ${stitches.length ? `<div class="stitch-tags">` + stitches.map(s =>
          `<span class="stitch-tag" data-stitch="${s.id}"><span class="sym">${esc(s.symbol)}</span>${esc(s.name)}</span>`).join('') + `</div>`
          : '<span class="hint">未引用针法</span>'}
      </div>

      <div class="detail-section">
        <h3>📝 钩织步骤记录</h3>
        <div class="note-box">${esc(p.stepsText) || '（未填写）'}</div>
      </div>

      <div class="detail-section">
        <h3>🖼 关联图解</h3>
        ${diagram ? `<span class="pill">📐 库内图纸：${esc(diagram.name)}（${diagram.mode === 'round' ? '圈钩' : '片钩'}）</span>` : '<span class="hint">未关联库内图纸</span>'}
        ${p.externalDiagram ? `<div style="margin-top:10px"><img src="${esc(p.externalDiagram)}" style="max-width:100%;border-radius:12px"></div><div class="note-box" style="margin-top:8px">${esc(p.diagramNotes) || '（无批注）'}</div>` : (p.diagramNotes ? `<div class="note-box" style="margin-top:8px">${esc(p.diagramNotes)}</div>` : '')}
      </div>

      <div class="detail-section">
        <h3>⚠️ 踩坑 & 难点</h3>
        <div class="note-box">${esc(p.pitfalls) || '（无）'}</div>
      </div>

      <div class="detail-section">
        <h3>📈 进度记录</h3>
        <div class="proj-bar-row"><span>当前 ${p.progressCurrent || 0}/${p.progressTotal || '?'} ${p.progressUnit || '圈'}</span><span>${pct}%</span></div>
        <div class="proj-progress" style="margin:6px 0 12px"><i style="width:${pct}%"></i></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
          <input type="number" id="d-pcur" value="${p.progressCurrent || 0}" style="width:90px">
          <span style="align-self:center">/ ${p.progressTotal || '?'} ${p.progressUnit || '圈'}</span>
          <button class="btn sage sm" id="d-update">更新进度</button>
          <input type="text" id="d-marklabel" placeholder="标记行标签，如：收口行" style="flex:1;min-width:140px">
          <button class="btn butter sm" id="d-mark">标记重点行</button>
        </div>
        <div class="marked-rows">${marked.length ? marked.map(m => `<span class="mark-pill">⭐ ${esc(m.label)}</span>`).join('') : '<span class="hint">暂无标记</span>'}</div>
      </div>

      <div class="detail-section">
        <h3>💡 灵感来源</h3>
        <div class="note-box">${esc(p.inspiration) || '（无）'}</div>
      </div>

      <div class="modal-foot">
        <button class="btn lav" id="d-clone">🌀 复刻此作品</button>
        <button class="btn ghost" id="d-edit">编辑</button>
        <button class="btn primary" onclick="closeModal()">关闭</button>
      </div>`, true);

    $$('#modal [data-stitch]').forEach(t => t.onclick = () => openStitchDetail(t.dataset.stitch));
    $('#d-update').onclick = async () => {
      p.progressCurrent = +$('#d-pcur').value || 0; p.updatedAt = now();
      await DB.put('projects', p); await refreshAll(); openProjectDetail(id); renderArchive($('#content')); toast('进度已更新');
    };
    $('#d-mark').onclick = async () => {
      const lbl = $('#d-marklabel').value.trim(); if (!lbl) { toast('请输入标记标签'); return; }
      p.markedRows = p.markedRows || []; p.markedRows.push({ label: lbl }); p.updatedAt = now();
      await DB.put('projects', p); await refreshAll(); openProjectDetail(id); toast('已标记');
    };
    $('#d-edit').onclick = () => openProjectForm(id);
    $('#d-clone').onclick = () => cloneProject(id);
  }

  async function cloneProject(id) {
    const p = state.projects.find(x => x.id === id); if (!p) return;
    const copy = JSON.parse(JSON.stringify(p));
    copy.id = DB.uid('pr');
    copy.name = p.name + '（复刻）';
    copy.status = '待开工';
    copy.startDate = ''; copy.endDate = '';
    copy.progressCurrent = 0;
    copy.markedRows = [];
    copy.calcDraftId = '';
    copy.createdAt = now(); copy.updatedAt = now();
    await DB.put('projects', copy); await refreshAll(); closeModal(); renderArchive($('#content')); toast('已复刻为新作品');
  }

  /* ================= 页面2：针法库 ================= */
  function renderStitches(c) {
    const cards = state.stitches.map(s => {
      const used = state.projects.filter(p => (p.stitchIds || []).includes(s.id));
      const glyph = Glyph.has(s.symbol) ? Glyph.svg(s.symbol, 30) : '<span class="glyph-none">·</span>';
      return `<div class="stitch-card" data-id="${s.id}">
        <div class="sym-row"><span class="sym">${esc(s.symbol)}</span><span class="glyph-box" title="图解符号">${glyph}</span></div>
        <h4>${esc(s.name)}</h4>
        <p>${esc(s.instruction)}</p>
        <div class="used-by">💡 ${esc(s.tip)}</div>
        <div class="used-by">📚 用于 ${used.length} 件作品</div>
      </div>`;
    }).join('');
    c.innerHTML = `
      <div class="page-head">
        <div><h1>针法库</h1><div class="page-sub">钩织工具书 · 共 ${state.stitches.length} 条针法</div></div>
        <button class="btn primary" id="btn-new-stitch">＋ 新增针法</button>
      </div>
      <div class="stitch-list">${cards || '<div class="empty">针法库为空</div>'}</div>`;
    $('#btn-new-stitch').onclick = () => openStitchForm();
    $$('.stitch-card').forEach(card => card.onclick = () => openStitchDetail(card.dataset.id));
  }

  function openStitchForm(id) {
    const s = id ? state.stitches.find(x => x.id === id) : null;
    const v = (k) => s ? esc(s[k] || '') : '';
    openModal(`
      <div class="modal-head"><h2>${s ? '编辑针法' : '新增针法'}</h2><button class="icon-btn" onclick="closeModal()">✕</button></div>
      <div class="form-grid">
        <div class="row2">
          <div class="field"><label>针法符号缩写</label><input type="text" id="s-sym" value="${v('symbol')}" placeholder="如 CH"></div>
          <div class="field"><label>中文名称</label><input type="text" id="s-name" value="${v('name')}" placeholder="如 锁针"></div>
        </div>
        <div class="field"><label>操作文字说明</label><textarea id="s-inst">${v('instruction')}</textarea></div>
        <div class="field"><label>实操小提示</label><textarea id="s-tip" placeholder="容易出错的点、记法窍门">${v('tip')}</textarea></div>
      </div>
      <div class="modal-foot">
        ${s ? '<button class="btn danger" id="s-del">删除</button>' : ''}
        <button class="btn ghost" onclick="closeModal()">取消</button>
        <button class="btn primary" id="s-save">保存</button>
      </div>`);
    $('#s-save').onclick = async () => {
      const symbol = $('#s-sym').value.trim().toUpperCase();
      const name = $('#s-name').value.trim();
      if (!symbol || !name) { toast('请填写符号与名称'); return; }
      const obj = { id: s ? s.id : DB.uid('st'), symbol, name, instruction: $('#s-inst').value, tip: $('#s-tip').value, updatedAt: now() };
      if (!s) obj.createdAt = now();
      await DB.put('stitches', obj); await refreshAll(); closeModal(); renderStitches($('#content')); toast('已保存');
    };
    if (s) $('#s-del').onclick = () => confirmDelete('针法', s.name, async () => {
      await DB.del('stitches', s.id);
      // 从作品引用中移除
      for (const p of state.projects) {
        if ((p.stitchIds || []).includes(s.id)) { p.stitchIds = p.stitchIds.filter(x => x !== s.id); await DB.put('projects', p); }
      }
      await refreshAll(); closeModal(); renderStitches($('#content')); toast('已删除');
    });
  }

  function openStitchDetail(id) {
    const s = state.stitches.find(x => x.id === id); if (!s) return;
    const used = state.projects.filter(p => (p.stitchIds || []).includes(s.id));
    const detailGlyph = Glyph.has(s.symbol) ? `<span class="glyph-box detail-glyph" title="图解符号">${Glyph.svg(s.symbol, 34)}</span>` : '';
    openModal(`
      <div class="modal-head"><h2>${detailGlyph}${esc(s.symbol)} · ${esc(s.name)}</h2><button class="icon-btn" onclick="closeModal()">✕</button></div>
      <div class="detail-section">
        <h3>操作说明</h3><div class="note-box">${esc(s.instruction) || '（未填写）'}</div>
        <h3 style="margin-top:12px">💡 小提示</h3><div class="note-box">${esc(s.tip) || '—'}</div>
        <h3 style="margin-top:12px">📚 使用过此针法的作品</h3>
        ${used.length ? `<div class="stitch-tags">` + used.map(p => `<span class="stitch-tag" data-goproj="${p.id}">${esc(p.name)}</span>`).join('') + `</div>` : '<span class="hint">暂无作品使用</span>'}
      </div>
      <div class="modal-foot">
        <button class="btn ghost" id="st-edit">编辑</button>
        <button class="btn primary" onclick="closeModal()">关闭</button>
      </div>`);
    $('#st-edit').onclick = () => openStitchForm(id);
    $$('#modal [data-goproj]').forEach(t => t.onclick = () => { openProjectDetail(t.dataset.goproj); });
  }

  /* ================= 页面3：图纸图解设计区 ================= */
  function renderDiagram(c) {
    const cards = state.diagrams.map(d => `
      <div class="card click" data-id="${d.id}" style="cursor:pointer">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong>${esc(d.name)}</strong>
          <span class="pill">${d.mode === 'round' ? '🔵 圈钩' : '🔲 片钩'}</span>
        </div>
        <div class="proj-meta" style="margin-top:6px">${d.image ? '🖼 含参考图' : `网格 ${d.rows}×${d.cols}`} · ${esc(d.linkedProjectId ? (state.projects.find(p=>p.id===d.linkedProjectId)||{}).name : '未关联作品')}</div>
        <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">
          ${d.stepText ? '<span class="pill">📝 含文字步骤</span>' : ''}
          <button class="btn lav sm" data-3d="${d.id}">🧊 3D 预览</button>
        </div>
      </div>`).join('');
    c.innerHTML = `
      <div class="page-head">
        <div><h1>图纸图解设计区</h1><div class="page-sub">设计圈钩 / 片钩图解 · 支持图片批注与导出</div></div>
        <button class="btn primary" id="btn-new-diagram">＋ 新建图解</button>
      </div>
      <div class="grid cols-2">${cards || '<div class="empty">还没有图解，点击「新建图解」开始设计</div>'}</div>`;
    $('#btn-new-diagram').onclick = () => openDiagramEditor();
    $$('.card[data-id]').forEach(card => card.onclick = (e) => {
      if (e.target.closest('[data-3d]')) return;
      openDiagramEditor(card.dataset.id);
    });
    $$('[data-3d]').forEach(b => b.onclick = (e) => {
      e.stopPropagation();
      const d = state.diagrams.find(x => x.id === e.currentTarget.dataset['3d']);
      if (d) openDiagram3D(d);
    });
  }

  async function openDiagramEditor(id) {
    let d = id ? state.diagrams.find(x => x.id === id) : null;
    if (!d) {
      d = { id: DB.uid('dg'), name: '新图解', mode: 'round', rows: 8, cols: 10, cells: [], stepText: '', image: '', annotations: [], linkedProjectId: '' };
      d.cells = Array.from({ length: d.rows }, () => Array(d.cols).fill(''));
    }
    state.activeDiagram = JSON.parse(JSON.stringify(d));
    // —— 连续填充 & 撤回（编辑器级状态，重绘不丢） ——
    const undoStack = [];
    const MAX_UNDO = 60;
    let holdTimer = null;
    let painting = false;
    const snapshot = () => {
      undoStack.push(JSON.stringify(state.activeDiagram.cells));
      if (undoStack.length > MAX_UNDO) undoStack.shift();
    };
    const undo = () => {
      if (!undoStack.length) { toast('没有可撤回的操作了'); return; }
      state.activeDiagram.cells = JSON.parse(undoStack.pop());
      draw();
    };
    const stopPaint = () => { painting = false; if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } };
    // 全局监听：每次打开先解绑旧的（模块级持有），避免累积
    if (diagramStopHandler) { document.removeEventListener('mouseup', diagramStopHandler); document.removeEventListener('mouseleave', diagramStopHandler); }
    diagramStopHandler = stopPaint;
    document.addEventListener('mouseup', stopPaint);
    document.addEventListener('mouseleave', stopPaint);
    if (diagramKeyHandler) document.removeEventListener('keydown', diagramKeyHandler);
    diagramKeyHandler = (e) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
        if ($('#modal-mask').hidden || !$('#dg-undo')) return; // 仅图解编辑器内生效
        e.preventDefault(); undo();
      }
    };
    document.addEventListener('keydown', diagramKeyHandler);

    const draw = () => {
      const dd = state.activeDiagram;
      const SYMS = ['CH', 'X', 'V', 'A', 'W', 'M', 'T', 'TV', 'TA', 'TW', 'TM', 'F', 'FV', 'FA', 'FW', 'FM', 'E', 'EV', 'EA', 'EW', 'EM', 'SL', 'K', 'BLO', 'FLO', 'G', 'Q', 'N', 'NX', 'NT', 'NF', 'WX', 'WT'];
      const symBtns = SYMS.map(s => {
        const label = state.symMode === 'glyph' && Glyph.has(s) ? Glyph.svg(s, 26) : s;
        return `<button class="sym-btn ${state.selectedSym === s ? 'sel' : ''}" data-sym="${s}" title="${s}">${label}</button>`;
      }).join('');
      const projOpts = state.projects.map(p => `<option value="${p.id}" ${dd.linkedProjectId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
      let canvas;
      if (state.diagramView === 'step') {
        const rounds = parseStepText(dd.stepText || '');
        const countRows = rounds.map(r => `<div class="scr"><span>R${r.label}</span><b>${rowStitchCount(r.stitches)}</b> 针</div>`).join('');
        canvas = `<div class="step-view">
          <div class="step-toolbar">
            <span class="hint">支持 <b>R1：12X</b>、<b>R2：(X,V)*6</b>、<b>R3-R5：18X</b>、<b>第3圈：2X V*8</b>；符号大小写通用（x=X、ch=CH）；回车自动续下一圈号。</span>
            <button class="btn sage sm" id="dg-step-parse">解析到格子</button>
            <button class="btn ghost sm" id="dg-step-from-grid">从格子生成文字</button>
          </div>
          <div class="step-body">
            <textarea id="dg-step-text" class="step-textarea" spellcheck="false" placeholder="R1：6X&#10;R2：6V&#10;R3：(X,V)*6&#10;R4：24X">${esc(dd.stepText || '')}</textarea>
            <div class="step-counts" id="dg-step-counts"><div class="sc-head">针数</div>${countRows}</div>
          </div>
          <div class="step-stat" id="dg-step-stat">${rounds.length ? `已识别 ${rounds.length} 圈，共 ${rounds.reduce((s, r) => s + rowStitchCount(r.stitches), 0)} 针` : '尚未输入可识别的针法'}</div>
        </div>`;
      } else if (dd.image) {
        const anns = (dd.annotations || []).map((a, i) => `<div class="annot-dot" style="left:${a.x}%;top:${a.y}%" title="${esc(a.note)}">${i + 1}</div>`).join('');
        canvas = `<div class="annot-wrap"><img src="${esc(dd.image)}" id="annot-img"><div class="annot-layer" id="annot-layer">${anns}</div></div>
          <div class="hint" style="margin-top:6px">点击图片添加批注点；${state.annotMode ? '批注模式开启中' : '开启批注模式后点击图片即可标记'}</div>
          <button class="btn butter sm" id="toggle-annot">${state.annotMode ? '关闭批注' : '开启批注模式'}</button>`;
      } else {
        canvas = renderGrid(dd);
      }
      openModal(`
        <div class="modal-head"><h2>图解编辑器 · ${esc(dd.name)}</h2><button class="icon-btn" onclick="closeModal()">✕</button></div>
        <div class="diagram-toolbar">
          <input type="text" id="dg-name" value="${esc(dd.name)}" style="width:160px" placeholder="图解名称">
          <select id="dg-mode"><option value="round" ${dd.mode === 'round' ? 'selected' : ''}>圈钩（环形行）</option><option value="row" ${dd.mode === 'row' ? 'selected' : ''}>片钩（正反行）</option></select>
          <input type="number" id="dg-rows" value="${dd.rows}" style="width:70px" title="行数">
          <input type="number" id="dg-cols" value="${dd.cols}" style="width:70px" title="列数">
          <button class="btn sage sm" id="dg-resize">应用尺寸</button>
          <select id="dg-link"><option value="">— 关联作品 —</option>${projOpts}</select>
          <button class="btn ghost sm" id="dg-img">导入参考图</button>
          <input type="file" id="dg-img-file" accept="image/*" hidden>
        </div>
        <div class="sym-mode-row">
          <button class="btn sm ${state.diagramView === 'grid' ? 'primary' : 'ghost'}" id="view-grid">▦ 格子设计</button>
          <button class="btn sm ${state.diagramView === 'step' ? 'primary' : 'ghost'}" id="view-step">📝 文字步骤</button>
          <span class="hint" style="margin-left:6px">两种视图是同一份图解：文字解析成格子、格子也能生成文字</span>
        </div>
        <div class="sym-mode-row" id="sym-row" ${state.diagramView === 'step' ? 'hidden' : ''}>
          <button class="btn sm ${state.symMode === 'text' ? 'primary' : 'ghost'}" id="mode-text">Aa 文字符号</button>
          <button class="btn sm ${state.symMode === 'glyph' ? 'primary' : 'ghost'}" id="mode-glyph">✧ 图形符号</button>
          <span class="hint">两种只是显示方式，保存的数据相同，随时可切换</span>
        </div>
        <div class="symbol-palette" id="sym-palette" ${state.diagramView === 'step' ? 'hidden' : ''}>${symBtns}</div>
        <div class="hint" style="margin-bottom:6px" id="dg-hint">${state.diagramView === 'step'
          ? '在上方输入或粘贴图解文字，点「解析到格子」即可转成格子图；保存后可用 3D 预览。'
          : '选中符号后<b>单击</b>格子放置，再次点同符号清除；<b>按住拖动</b>可连续填充。撤回：<button class="btn ghost sm" id="dg-undo" title="Ctrl+Z">↩ 撤回</button>（Ctrl+Z）　清空：<button class="btn ghost sm" id="dg-clear">清空格子</button>　导出：<button class="btn lav sm" id="dg-export">导出 PNG</button>　当前：<b id="cur-sym">${state.selectedSym}</b>'}
          <span style="float:right">3D 预览：<button class="btn lav sm" id="dg-3d">🧊 立体图预览</button></span>
        </div>
        <div id="dg-canvas">${canvas}</div>
        <div class="modal-foot">
          ${id ? '<button class="btn danger" id="dg-del">删除</button>' : ''}
          <button class="btn ghost" onclick="closeModal()">取消</button>
          <button class="btn primary" id="dg-save">保存图解</button>
        </div>`, true);

      $('#view-grid').onclick = () => { if (state.diagramView !== 'grid') { state.diagramView = 'grid'; draw(); } };
      $('#view-step').onclick = () => {
        if (state.diagramView !== 'step') {
          if (!dd.stepText) {
            dd.stepText = (dd.cells || []).some(row => (row || []).some(Boolean)) ? cellsToStepText(dd) : 'R1：';
          }
          state.diagramView = 'step'; draw();
        }
      };
      if ($('#dg-step-text')) {
        const syncStepStat = () => {
          const rounds = parseStepText(dd.stepText);
          $('#dg-step-stat').textContent = rounds.length
            ? `已识别 ${rounds.length} 圈，共 ${rounds.reduce((s, r) => s + rowStitchCount(r.stitches), 0)} 针`
            : '尚未输入可识别的针法';
          const box = $('#dg-step-counts');
          if (box) box.innerHTML = '<div class="sc-head">针数</div>' + rounds.map(r =>
            `<div class="scr"><span>R${r.label}</span><b>${rowStitchCount(r.stitches)}</b> 针</div>`).join('');
        };
        $('#dg-step-text').oninput = (e) => { dd.stepText = e.target.value; syncStepStat(); };
        // 回车自动续下一行圈号：R1：→ R2：→ …
        $('#dg-step-text').onkeydown = (e) => {
          if (e.key !== 'Enter' || e.isComposing) return;
          e.preventDefault();
          const ta = e.target, pos = ta.selectionStart, end = ta.selectionEnd;
          const before = ta.value.slice(0, pos);
          const lines = before.split('\n');
          const m = lines[lines.length - 1].match(/^\s*(?:R|r|第)?\s*(\d+)/);
          const n = m ? parseInt(m[1], 10) + 1 : lines.length + 1;
          const ins = `\nR${n}：`;
          ta.value = ta.value.slice(0, pos) + ins + ta.value.slice(end);
          const np = pos + ins.length;
          ta.selectionStart = ta.selectionEnd = np;
          dd.stepText = ta.value;
          syncStepStat();
        };
        $('#dg-step-parse').onclick = () => {
          const rounds = parseStepText(dd.stepText || '');
          if (!rounds.length) { toast('没识别到针法，试试 R1: 12X 这样的写法'); return; }
          snapshot();
          const g = roundsToCells(rounds);
          dd.rows = g.rows; dd.cols = g.cols; dd.cells = g.cells;
          draw(); toast(`已解析 ${rounds.length} 圈到格子图`);
        };
        $('#dg-step-from-grid').onclick = () => {
          dd.stepText = cellsToStepText(dd);
          draw(); toast('已从格子图生成文字步骤');
        };
      }
      $$('#sym-palette .sym-btn').forEach(b => b.onclick = () => { state.selectedSym = b.dataset.sym; $('#cur-sym').textContent = state.selectedSym; $$('#sym-palette .sym-btn').forEach(x => x.classList.toggle('sel', x === b)); });
      $('#mode-text').onclick = () => { if (state.symMode !== 'text') { state.symMode = 'text'; draw(); } };
      $('#mode-glyph').onclick = () => { if (state.symMode !== 'glyph') { state.symMode = 'glyph'; draw(); } };
      $('#dg-3d').onclick = () => openDiagram3D(dd);
      $('#dg-name').oninput = (e) => dd.name = e.target.value;
      $('#dg-mode').onchange = (e) => { dd.mode = e.target.value; };
      $('#dg-resize').onclick = () => {
        const r = Math.max(1, Math.min(40, +$('#dg-rows').value || 8));
        const col = Math.max(1, Math.min(40, +$('#dg-cols').value || 10));
        snapshot();
        const old = dd.cells; dd.rows = r; dd.cols = col;
        const nc = Array.from({ length: r }, (_, i) => Array.from({ length: col }, (_, j) => (old[i] && old[i][j]) || ''));
        dd.cells = nc; draw();
      };
      $('#dg-link').onchange = (e) => dd.linkedProjectId = e.target.value;
      $('#dg-img').onclick = () => $('#dg-img-file').click();
      $('#dg-img-file').onchange = async (e) => {
        const url = await fileToDataURL(e.target); if (url) { dd.image = url; dd.annotations = []; draw(); }
      };
      if ($('#toggle-annot')) $('#toggle-annot').onclick = () => { state.annotMode = !state.annotMode; draw(); };
      if ($('#annot-layer')) {
        $('#annot-layer').onclick = async (e) => {
          if (!state.annotMode) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const x = ((e.clientX - rect.left) / rect.width * 100);
          const y = ((e.clientY - rect.top) / rect.height * 100);
          const note = prompt('给这个批注点写点说明：'); if (note === null) return;
          dd.annotations = dd.annotations || []; dd.annotations.push({ x: +x.toFixed(1), y: +y.toFixed(1), note });
          draw();
        };
      }
      if ($('#dg-undo')) $('#dg-undo').onclick = undo;
      if ($('#dg-clear')) $('#dg-clear').onclick = () => { snapshot(); dd.cells = Array.from({ length: dd.rows }, () => Array(dd.cols).fill('')); draw(); };
      if ($('#dg-export')) $('#dg-export').onclick = () => exportDiagramPNG(dd);
      // 单个格子的写入：填充 selectedSym；可选 toggle（单击同符号时清除）
      const paintCell = (cell, toggle) => {
        const r = +cell.dataset.r, c2 = +cell.dataset.c;
        const cur = dd.cells[r][c2];
        const val = toggle && cur === state.selectedSym ? '' : state.selectedSym;
        if (cur === val) return false;
        dd.cells[r][c2] = val;
        const content = val ? (state.symMode === 'glyph' && Glyph.has(val) ? Glyph.svg(val, 24) : esc(val)) : '';
        cell.innerHTML = content;
        cell.classList.toggle('filled', !!val);
        return true;
      };
      const gridEl = $('#dg-canvas');
      if (gridEl) {
        gridEl.addEventListener('mousedown', (e) => {
          const cell = e.target.closest('.cell:not(.row-label)'); if (!cell || dd.image) return;
          e.preventDefault();
          snapshot(); // 改动前存快照：一次点击/一次长按拖动 = 一步撤回
          painting = false;
          paintCell(cell, true); // 单击立即放置（同符号则清除）
          holdTimer = setTimeout(() => { painting = true; }, 300); // 按住 0.3s 进入连续模式
        });
        gridEl.addEventListener('mouseover', (e) => {
          if (!painting) return;
          const cell = e.target.closest('.cell:not(.row-label)'); if (!cell || dd.image) return;
          paintCell(cell, false); // 连续模式：只填充，不 toggle，避免来回擦
        });
      }
      $('#dg-save').onclick = async () => {
        if (state.diagramView === 'step' && dd.stepText) {
          const rounds = parseStepText(dd.stepText);
          if (rounds.length) { const g = roundsToCells(rounds); dd.rows = g.rows; dd.cols = g.cols; dd.cells = g.cells; }
        }
        const obj = { ...dd, name: dd.name || '未命名图解', updatedAt: now() };
        if (!id) obj.createdAt = now();
        await DB.put('diagrams', obj); await refreshAll(); closeModal(); renderDiagram($('#content')); toast('图解已保存');
      };
      if (id) $('#dg-del').onclick = () => confirmDelete('图解', dd.name, async () => {
        await DB.del('diagrams', dd.id); await refreshAll(); closeModal(); renderDiagram($('#content')); toast('已删除');
      });
    };
    draw();
  }

  function renderGrid(dd) {
    let html = '<div class="grid-canvas" style="grid-template-columns:36px repeat(' + dd.cols + ',1fr) 74px">';
    html += `<div class="cell row-label" style="font-size:11px">针数</div>`;
    for (let i = 0; i < dd.rows; i++) {
      const label = dd.mode === 'round' ? 'R' + (i + 1) : ((i % 2 === 0) ? '正' : '反') + (i + 1);
      html += `<div class="cell row-label">${label}</div>`;
      for (let j = 0; j < dd.cols; j++) {
        const v = dd.cells[i] ? dd.cells[i][j] : '';
        const content = v ? (state.symMode === 'glyph' && Glyph.has(v) ? Glyph.svg(v, 24) : esc(v)) : '';
        html += `<div class="cell ${v ? 'filled' : ''}" data-r="${i}" data-c="${j}">${content}</div>`;
      }
      const rowSyms = (dd.cells[i] || []).filter(Boolean);
      const cnt = rowStitchCount(rowSyms);
      html += `<div class="cell row-count" data-row="${i}" title="本行实际针数（加针 V=2、三加针 W=3，减针/普通针=1）">${rowSyms.length ? `<b>${cnt}</b> 针` : '—'}</div>`;
    }
    html += '</div>';
    return html;
  }

  /* ===== 3D 立体图预览（按圈数与针法生成，可拖拽旋转/滚轮缩放） ===== */
  let p3dRaf = null, p3dMoveHandler = null, p3dUpHandler = null;
  function openDiagram3D(dd) {
    const symRounds = (dd.cells || []).map(row => (row || []).filter(Boolean)).filter(r => r.length);
    if (!symRounds.length) { toast('这个图解还没有针法，先填充格子或输入文字步骤'); return; }
    const flat = dd.mode !== 'round';
    // 每圈针法展开成真实针目：V=2针、W=3针，其余=1针；支持手动覆盖针数
    const overrides = dd.p3dCounts || {};
    let roundIdx = 0;
    const rounds = symRounds.map((syms, i) => {
      const expanded = expandRowToStitches(syms);
      const key = String(i);
      const ov = overrides[key];
      if (ov && ov > 0) {
        while (expanded.length < ov) expanded.push('X');
        if (expanded.length > ov) expanded.length = ov;
      }
      return expanded;
    });
    const countInputs = symRounds.map((syms, i) =>
      `<label class="p3d-cnt">R${i + 1}<input type="number" min="1" max="500" value="${rounds[i].length}" data-i="${i}" title="手动调整本圈针数"></label>`).join('');
    openModal(`
      <div class="modal-head"><h2>🧊 立体图预览 · ${esc(dd.name)}</h2><button class="icon-btn" onclick="closeModal()">✕</button></div>
      <div class="p3d-bar">
        <span class="pill">${flat ? '🔲 片钩' : '🔵 圈钩'}</span>
        <span class="hint">${rounds.length} ${flat ? '行' : '圈'} · ${rounds.reduce((s, r) => s + r.length, 0)} 针</span>
        <span style="flex:1"></span>
        <button class="btn ghost sm" id="p3d-spin">⏸ 自动旋转</button>
        <button class="btn ghost sm" id="p3d-reset">重置视角</button>
        <button class="btn lav sm" id="p3d-save">导出 PNG</button>
      </div>
      <div class="p3d-counts"><span class="hint">每${flat ? '行' : '圈'}针数（按真实针数排列，可手动改）：</span>${countInputs}</div>
      <div class="p3d-wrap"><canvas id="p3d-canvas" width="860" height="560"></canvas></div>
      <div class="hint" style="margin-top:6px">拖拽旋转 · 滚轮缩放 · 统一针目颜色，不作针法区分；每${flat ? '行' : '圈'}按真实针数摆放，右侧标签直接标出针数（示意，非真实织物渲染）</div>
      <div class="modal-foot"><button class="btn ghost" onclick="closeModal()">关闭</button></div>
    `, true);
    const canvas = $('#p3d-canvas'), ctx = canvas.getContext('2d');
    let yaw = -0.55, pitch = 0.48, zoom = 1, spin = true, drag = false, lx = 0, ly = 0;
    const W = canvas.width, H = canvas.height;
    const project = (x, y, z) => {
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      const x1 = x * cy - z * sy, z1 = x * sy + z * cy;
      const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
      const k = 900 / (900 + z2 + 190);
      return { x: x1 * k, y: y2 * k, z: z2 };
    };
    const STITCH_INK = '#C08A72';   // 统一毛线色：3D 里不按针法分色
    const STITCH_EDGE = '#7C5A49';
    const render = () => {
      ctx.clearRect(0, 0, W, H);
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#FFFDF9'); bg.addColorStop(1, '#F6EFE6');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      const raw = [];
      rounds.forEach((sts, ri) => {
        const N = sts.length;
        const R = flat ? 0 : Math.max(2.6, N * 0.62);
        const y = ri * 1.85;
        sts.forEach((sym, j) => {
          const ang = flat ? 0 : (j / N) * Math.PI * 2 + (ri % 2) * Math.PI / N;
          const x = flat ? (j - (N - 1) / 2) * 0.95 : R * Math.cos(ang);
          const z = flat ? 0 : R * Math.sin(ang);
          raw.push({ p: project(x, y, z), ri });
        });
      });
      let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
      raw.forEach(o => { minX = Math.min(minX, o.p.x); maxX = Math.max(maxX, o.p.x); minY = Math.min(minY, o.p.y); maxY = Math.max(maxY, o.p.y); });
      const fit = Math.min((W - 110) / Math.max(1, maxX - minX), (H - 110) / Math.max(1, maxY - minY), 14);
      const cx = W / 2 - (minX + maxX) / 2 * fit, cy0 = H / 2 + (minY + maxY) / 2 * fit;
      const all = raw.map(o => ({ sx: cx + o.p.x * fit * zoom, sy: cy0 - o.p.y * fit * zoom, z: o.p.z, ri: o.ri }));
      all.sort((a, b) => b.z - a.z);
      const zmin = Math.min(...all.map(o => o.z)), zmax = Math.max(...all.map(o => o.z));
      const rad = Math.min(10, Math.max(3.4, 4.6 * fit / 8 * zoom));
      // 统一针目：V 形钩针（一眼能逐针数），仅用明暗表示前后层次
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      all.forEach(o => {
        const t = zmax === zmin ? 0.5 : (o.z - zmin) / (zmax - zmin);
        ctx.globalAlpha = 0.72 + 0.28 * t;
        ctx.beginPath();
        ctx.moveTo(o.sx - rad, o.sy - rad * 0.45);
        ctx.lineTo(o.sx, o.sy + rad * 0.7);
        ctx.lineTo(o.sx + rad, o.sy - rad * 0.45);
        ctx.strokeStyle = STITCH_EDGE; ctx.lineWidth = Math.max(2.2, rad * 0.72); ctx.stroke();
        ctx.strokeStyle = STITCH_INK;  ctx.lineWidth = Math.max(1.3, rad * 0.44); ctx.stroke();
      });
      ctx.globalAlpha = 1;
      // 每圈/行针数标签直接画在图上，解决“看不出每行有几针”
      rounds.forEach((sts, ri) => {
        const pts = all.filter(o => o.ri === ri);
        if (!pts.length) return;
        const maxSx = Math.max(...pts.map(o => o.sx));
        const minSx = Math.min(...pts.map(o => o.sx));
        const avgSy = pts.reduce((s, o) => s + o.sy, 0) / pts.length;
        const label = `R${ri + 1} · ${sts.length}针`;
        ctx.font = 'bold 12px sans-serif';
        const tw = ctx.measureText(label).width;
        let lx = maxSx + 14;
        if (lx + tw + 10 > W - 6) lx = minSx - tw - 14;
        lx = Math.max(6, lx);
        const ly = Math.max(16, Math.min(H - 16, avgSy));
        ctx.fillStyle = 'rgba(255,253,249,.94)';
        ctx.strokeStyle = 'rgba(150,120,100,.38)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(lx - 6, ly - 11, tw + 12, 22, 11);
        else ctx.rect(lx - 6, ly - 11, tw + 12, 22);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#6E4F40';
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(label, lx, ly);
      });
    };
    const animate = () => { if (spin && !drag) { yaw += 0.006; render(); } p3dRaf = requestAnimationFrame(animate); };
    canvas.onmousedown = (e) => { drag = true; lx = e.clientX; ly = e.clientY; };
    p3dMoveHandler = (e) => { if (!drag) return; yaw += (e.clientX - lx) * 0.012; pitch = Math.max(-1.2, Math.min(1.2, pitch + (e.clientY - ly) * 0.01)); lx = e.clientX; ly = e.clientY; render(); };
    p3dUpHandler = () => { drag = false; };
    window.addEventListener('mousemove', p3dMoveHandler);
    window.addEventListener('mouseup', p3dUpHandler);
    canvas.onwheel = (e) => { e.preventDefault(); zoom = Math.max(0.35, Math.min(3, zoom * (e.deltaY > 0 ? 0.9 : 1.1))); render(); };
    $$('#p3d-counts .p3d-cnt input').forEach(inp => {
      inp.onchange = () => {
        const i = +inp.dataset.i;
        const n = Math.max(1, Math.min(500, parseInt(inp.value, 10) || 1));
        inp.value = n;
        dd.p3dCounts = dd.p3dCounts || {};
        dd.p3dCounts[String(i)] = n;
        rounds[i] = expandRowToStitches(symRounds[i]);
        if (n > rounds[i].length) { while (rounds[i].length < n) rounds[i].push('X'); }
        else if (n < rounds[i].length) rounds[i].length = n;
        render();
      };
    });
    $('#p3d-spin').onclick = () => { spin = !spin; $('#p3d-spin').textContent = spin ? '⏸ 自动旋转' : '▶ 自动旋转'; };
    $('#p3d-reset').onclick = () => { yaw = -0.55; pitch = 0.48; zoom = 1; render(); };
    $('#p3d-save').onclick = () => { const a = document.createElement('a'); a.href = canvas.toDataURL('image/png'); a.download = (dd.name || '图解') + '-3D.png'; a.click(); toast('已导出 3D 预览图'); };
    render(); animate();
  }

  function exportDiagramPNG(dd) {
    const cell = 46, pad = 10;
    const canvas = document.createElement('canvas');
    const w = pad * 2 + (dd.cols) * cell;
    const h = pad * 2 + dd.rows * cell;
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFDF9'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#E7DBCC'; ctx.fillStyle = '#5B5147';
    ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < dd.rows; i++) {
      for (let j = 0; j < dd.cols; j++) {
        const x = pad + j * cell, y = pad + i * cell;
        ctx.strokeRect(x, y, cell, cell);
        const v = dd.cells[i] ? dd.cells[i][j] : '';
        if (v && state.symMode === 'glyph' && Glyph.has(v)) {
          Glyph.paint(ctx, v, x + cell / 2, y + cell / 2, 32, '#B85C5C');
        } else if (v) {
          ctx.fillText(v, x + cell / 2, y + cell / 2);
        }
      }
    }
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = (dd.name || '图解') + '.png';
    a.click();
    toast('已导出 PNG');
  }

  /* ================= 页面3.5：像素图解（莫兰迪色格） ================= */
  const MORANDI = [
    { color: '#C9ADA7', label: '短针 X' }, { color: '#D9C0B7', label: '加针 V' },
    { color: '#B08D80', label: '减针 A' }, { color: '#D4C3A3', label: '锁针 CH' },
    { color: '#A8B5A0', label: '中长针 T' }, { color: '#8FA9A5', label: '长针 F' },
    { color: '#9FB3C8', label: '长长针 E' }, { color: '#B4A7B5', label: '引拔 SL' },
    { color: '#C7B9B1', label: '空针 K' }, { color: '#9A9A94', label: '内钩 NX' },
    { color: '#7E8B85', label: '外钩 WX' }, { color: '#E4DBD0', label: '辫子针' }
  ];

  function pixelPreview(dd) {
    if (!dd || !dd.cells) return '';
    const step = 6, legend = dd.legend || MORANDI;
    let rects = '';
    for (let i = 0; i < dd.cells.length; i++) {
      for (let j = 0; j < (dd.cells[i] || []).length; j++) {
        const v = dd.cells[i][j];
        if (v >= 0 && legend[v]) rects += `<rect x="${j * step}" y="${i * step}" width="${step}" height="${step}" fill="${legend[v].color}"/>`;
      }
    }
    return `<svg viewBox="0 0 ${dd.cols * step} ${dd.rows * step}" width="${dd.cols * step}" height="${dd.rows * step}" style="max-width:100%;height:auto;border-radius:6px;background:#FFFDF9">${rects}</svg>`;
  }

  function renderPixels(c) {
    const cards = state.pixels.map(p => `
      <div class="card click" data-id="${p.id}" style="cursor:pointer">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong>${esc(p.name)}</strong><span class="pill">🟩 ${p.rows}×${p.cols}</span>
        </div>
        <div class="px-preview">${pixelPreview(p) || '<span class="hint">（空白图纸）</span>'}</div>
        <div class="proj-meta" style="margin-top:6px">🎨 ${(p.legend || MORANDI).length} 色 · ${esc(p.memo || '双击编辑图例')}</div>
      </div>`).join('');
    c.innerHTML = `
      <div class="page-head">
        <div><h1>像素图解</h1><div class="page-sub">莫兰迪色格设计 · 适合蕾丝线与像素花样 · 颜色对应针法</div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn ghost" id="btn-import-png">⬆ 从 PNG 导入</button>
          <button class="btn primary" id="btn-new-pixel">＋ 新建像素图解</button>
        </div>
      </div>
      <div class="grid cols-2">${cards || '<div class="empty">还没有像素图解，点「新建像素图解」开始画花样</div>'}</div>`;
    $('#btn-new-pixel').onclick = () => openPixelEditor();
    $('#btn-import-png').onclick = () => openPixelImport();
    $$('.card[data-id]').forEach(card => card.onclick = () => openPixelEditor(card.dataset.id));
  }

  function openPixelEditor(id, preset) {
    let p = id ? state.pixels.find(x => x.id === id) : null;
    if (!p) {
      p = preset ? { ...preset, id: preset.id || DB.uid('px') }
        : { id: DB.uid('px'), name: '新像素图解', rows: 16, cols: 16, cells: [], legend: MORANDI.map(x => ({ ...x })), memo: '' };
      if (!p.cells || !p.cells.length) p.cells = Array.from({ length: p.rows }, () => Array(p.cols).fill(-1));
      if (!p.legend || !p.legend.length) p.legend = MORANDI.map(x => ({ ...x }));
    }
    const dd = JSON.parse(JSON.stringify(p));
    dd.legend = dd.legend && dd.legend.length ? dd.legend : MORANDI.map(x => ({ ...x }));
    const normCells = () => {
      dd.cells = Array.from({ length: dd.rows }, (_, i) =>
        Array.from({ length: dd.cols }, (_, j) => (dd.cells[i] && dd.cells[i][j] != null) ? dd.cells[i][j] : -1));
    };
    normCells();
    if (state.pixelColor >= dd.legend.length) state.pixelColor = 0;
    const projOpts = state.projects.map(pr => `<option value="${pr.id}" ${dd.linkedProjectId === pr.id ? 'selected' : ''}>${esc(pr.name)}</option>`).join('');
    // 涂色定时器与停止函数：整个编辑器只建一次，避免每次重绘重复绑定
    let holdTimer = null;
    const stopPaint = () => { state.pixelPainting = false; if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } };
    document.addEventListener('mouseup', stopPaint);
    document.addEventListener('mouseleave', stopPaint);

    const draw = () => {
      const swatches = dd.legend.map((col, i) => `
        <div class="px-swatch ${(!state.pixelEraser && state.pixelColor === i) ? 'sel' : ''}" data-i="${i}" style="border-color:${col.color}" title="${esc(col.label || ('颜色' + (i + 1)))}">
          <span class="px-chip" style="background:${col.color}"></span>
        </div>`).join('');
      const legendInputs = dd.legend.map((col, i) => `
        <div class="px-legend-item"><span class="px-chip" style="background:${col.color}"></span>
          <input type="text" class="px-label" data-i="${i}" value="${esc(col.label)}" title="该颜色代表的针法">
        </div>`).join('');
      let grid = '<div class="px-grid" id="px-grid" style="grid-template-columns:26px repeat(' + dd.cols + ',22px)">';
      grid += '<div class="px-corner"></div>';
      for (let j = 0; j < dd.cols; j++) grid += `<div class="px-ruler">${j + 1}</div>`;
      for (let i = 0; i < dd.rows; i++) {
        grid += `<div class="px-ruler">${i + 1}</div>`;
        for (let j = 0; j < dd.cols; j++) {
          const v = dd.cells[i][j];
          const bg = v >= 0 && dd.legend[v] ? dd.legend[v].color : '';
          grid += `<div class="px-cell ${v >= 0 ? 'filled' : ''}" data-r="${i}" data-c="${j}" style="background:${bg}"></div>`;
        }
      }
      grid += '</div>';
      openModal(`
        <div class="modal-head"><h2>🟩 像素图解 · ${esc(dd.name)}</h2><button class="icon-btn" onclick="closeModal()">✕</button></div>
        <div class="diagram-toolbar">
          <input type="text" id="px-name" value="${esc(dd.name)}" style="width:150px" placeholder="图解名称">
          <input type="number" id="px-rows" value="${dd.rows}" style="width:64px" title="行数" min="1" max="80">
          <span class="hint">行 ×</span>
          <input type="number" id="px-cols" value="${dd.cols}" style="width:64px" title="列数" min="1" max="80">
          <button class="btn sage sm" id="px-resize">应用尺寸</button>
          <select id="px-link"><option value="">— 关联作品 —</option>${projOpts}</select>
          <button class="btn lav sm" id="px-export">⬇ 导出 PNG</button>
        </div>
        <div class="px-tools">
          <button class="btn sm ${!state.pixelEraser ? 'primary' : 'ghost'}" id="px-brush">🖌 画笔</button>
          <button class="btn sm ${state.pixelEraser ? 'primary' : 'ghost'}" id="px-eraser">🩹 橡皮擦</button>
          <button class="btn ghost sm" id="px-clear">清空格子</button>
          <span class="hint">点色块选颜色 → <b>单击</b>格子涂一格；<b>按住不放</b>可连续拖动涂色，松手即停</span>
        </div>
        <div class="px-palette" id="px-palette">${swatches}</div>
        <details class="px-legend-fold"><summary>🏷 设置各颜色代表的针法（用于导出图例）</summary>
          <div class="px-legend-list">${legendInputs}</div>
        </details>
        <div class="px-canvas-wrap" id="px-canvas-wrap">${grid}</div>
        <div class="field" style="margin-top:8px"><label>图例 / 备注</label><input type="text" id="px-memo" value="${esc(dd.memo || '')}" placeholder="如：蓝色=长针，米色=短针"></div>
        <div class="modal-foot">
          ${id ? '<button class="btn danger" id="px-del">删除</button>' : ''}
          <button class="btn ghost" onclick="closeModal()">取消</button>
          <button class="btn primary" id="px-save">保存图解</button>
        </div>`, true);

      const apply = (el) => {
        const r = +el.dataset.r, c2 = +el.dataset.c;
        const val = state.pixelEraser ? -1 : state.pixelColor;
        if (dd.cells[r][c2] === val) return;
        dd.cells[r][c2] = val;
        el.style.background = val >= 0 && dd.legend[val] ? dd.legend[val].color : '';
        el.classList.toggle('filled', val >= 0);
      };
      const gridEl = $('#px-grid');
      gridEl.addEventListener('mousedown', (e) => {
        const cell = e.target.closest('.px-cell'); if (!cell) return;
        e.preventDefault();
        apply(cell); // 单击立即涂/擦一格
        holdTimer = setTimeout(() => { state.pixelPainting = true; }, 300); // 按住 0.3s 后进入连续模式
      });
      gridEl.addEventListener('mouseover', (e) => {
        if (!state.pixelPainting) return;
        const cell = e.target.closest('.px-cell'); if (cell) apply(cell);
      });

      $$('#px-palette .px-swatch').forEach(sw => sw.onclick = () => {
        state.pixelColor = +sw.dataset.i; state.pixelEraser = false; draw();
      });
      $$('.px-legend-list .px-label').forEach(inp => inp.onchange = () => {
        dd.legend[+inp.dataset.i].label = inp.value;
      });
      $('#px-brush').onclick = () => { state.pixelEraser = false; draw(); };
      $('#px-eraser').onclick = () => { state.pixelEraser = true; draw(); };
      $('#px-name').oninput = (e) => dd.name = e.target.value;
      $('#px-memo').oninput = (e) => dd.memo = e.target.value;
      $('#px-link').onchange = (e) => dd.linkedProjectId = e.target.value;
      $('#px-resize').onclick = () => {
        const r = Math.max(1, Math.min(80, +$('#px-rows').value || 16));
        const col = Math.max(1, Math.min(80, +$('#px-cols').value || 16));
        dd.rows = r; dd.cols = col; normCells(); draw();
      };
      $('#px-clear').onclick = () => {
        if (!confirm('确定清空所有格子？')) return;
        dd.cells = Array.from({ length: dd.rows }, () => Array(dd.cols).fill(-1)); draw();
      };
      $('#px-export').onclick = () => exportPixelPNG(dd);
      $('#px-save').onclick = async () => {
        const obj = { ...dd, name: dd.name || '未命名像素图解', updatedAt: now() };
        if (!id) obj.createdAt = now();
        await DB.put('pixels', obj); await refreshAll(); closeModal(); renderPixels($('#content')); toast('像素图解已保存');
      };
      if (id) $('#px-del').onclick = () => confirmDelete('像素图解', dd.name, async () => {
        await DB.del('pixels', dd.id); await refreshAll(); closeModal(); renderPixels($('#content')); toast('已删除');
      });
    };
    draw();
  }

  function exportPixelPNG(dd) {
    const cell = 24, pad = 26, ruler = 26;
    const legendRows = Math.ceil(dd.legend.length / 4);
    const w = ruler + dd.cols * cell + pad;
    const h = ruler + dd.rows * cell + pad + 20 + legendRows * 24;
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFDF9'; ctx.fillRect(0, 0, w, h);
    ctx.font = '11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#8A7E72';
    for (let j = 0; j < dd.cols; j++) ctx.fillText(String(j + 1), ruler + j * cell + cell / 2, ruler / 2);
    for (let i = 0; i < dd.rows; i++) ctx.fillText(String(i + 1), ruler / 2, ruler + i * cell + cell / 2);
    ctx.strokeStyle = '#E7DBCC';
    for (let i = 0; i < dd.rows; i++) {
      for (let j = 0; j < dd.cols; j++) {
        const x = ruler + j * cell, y = ruler + i * cell;
        ctx.strokeRect(x, y, cell, cell);
        const v = dd.cells[i][j];
        if (v >= 0 && dd.legend[v]) {
          ctx.fillStyle = dd.legend[v].color;
          ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
        }
      }
    }
    const ly = ruler + dd.rows * cell + 18;
    ctx.textAlign = 'left'; ctx.font = '12px sans-serif'; ctx.fillStyle = '#5B5147';
    ctx.fillText('图例：', 8, ly + 4);
    dd.legend.forEach((col, i) => {
      const col2 = i % 4, row = Math.floor(i / 4);
      const x = 8 + col2 * (w - 16) / 4, y = ly + 20 + row * 24;
      ctx.fillStyle = col.color; ctx.fillRect(x, y, 16, 16);
      ctx.strokeStyle = '#E7DBCC'; ctx.strokeRect(x, y, 16, 16);
      ctx.fillStyle = '#5B5147'; ctx.fillText(col.label || ('颜色' + (i + 1)), x + 21, y + 8);
    });
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = (dd.name || '像素图解') + '.png';
    a.click();
    toast('像素图解 PNG 已导出');
  }

  /* ===== PNG 反向识别导入（新建图解，绝不覆盖已有图解） ===== */
  let pixelImportPasteHandler = null; // 粘贴监听，打开向导时重绑、关闭后自清理
  let diagramStopHandler = null;      // 图解编辑器：连续填充停止监听（模块级，避免累积）
  let diagramKeyHandler = null;       // 图解编辑器：Ctrl+Z 监听（模块级，避免累积）
  function hexToRgb(hex) {
    const s = String(hex || '').replace('#', '');
    return [parseInt(s.slice(0, 2), 16) || 0, parseInt(s.slice(2, 4), 16) || 0, parseInt(s.slice(4, 6), 16) || 0];
  }
  // 在调色板中找最接近的颜色（欧氏距离）；用户要求"对应不上就取相近的"
  function nearestSwatch(rgb, legend) {
    let bi = -1, bd = Infinity;
    legend.forEach((c, i) => {
      const cc = hexToRgb(c.color);
      const d = (rgb[0] - cc[0]) ** 2 + (rgb[1] - cc[1]) ** 2 + (rgb[2] - cc[2]) ** 2;
      if (d < bd) { bd = d; bi = i; }
    });
    return { index: bi, dist: Math.sqrt(bd) };
  }
  function openPixelImport() {
    const legend = MORANDI.map(x => ({ ...x })); // 完整莫兰迪色板（匹配基准）
    let img = null, cells = null, stats = null;
    let usedLegend = legend; // 识别后只保留实际用到的颜色（不自动填补未用色）

    openModal(`
      <div class="modal-head"><h2>⬆ 从 PNG 导入像素图解</h2><button class="icon-btn" onclick="closeModal()">✕</button></div>
      <p class="hint" style="line-height:1.75;margin:4px 0 12px">
        导入后会<b>新建一张图解</b>，不会覆盖你已有的任何图解，确认无误后点「保存图解」才真正入库。<br>
        可选文件或<b>直接 Ctrl+V 粘贴</b>图片；颜色匹配到最接近的莫兰迪色，白色/透明视为空格。<br>
        <b>图例只保留图中实际用到的颜色</b>，不会自动填满 12 色。
      </p>
      <div class="pximp-pick">
        <label class="btn sage sm" for="pximp-file">① 选择图片</label>
        <input type="file" id="pximp-file" accept="image/png,image/jpeg,image/webp" hidden>
        <span class="hint">或 Ctrl+V 粘贴</span>
        <span class="hint" id="pximp-fname">尚未选择图片</span>
      </div>
      <div id="pximp-body" hidden>
        <div class="pximp-preview"><img id="pximp-img" alt="待导入图片预览"></div>
        <div class="row3">
          <div class="field"><label>行数</label><input type="number" id="pximp-rows" min="1" max="80" value="16"></div>
          <div class="field"><label>列数</label><input type="number" id="pximp-cols" min="1" max="80" value="16"></div>
          <div class="field"><label>格子大小(px)</label><input type="number" id="pximp-cell" min="2" max="200" value="24"></div>
        </div>
        <div class="row3">
          <div class="field"><label>左边距(px)</label><input type="number" id="pximp-ox" min="0" value="26"></div>
          <div class="field"><label>上边距(px)</label><input type="number" id="pximp-oy" min="0" value="26"></div>
          <div class="field"><label>新图解名称</label><input type="text" id="pximp-name" value="导入的像素图解"></div>
        </div>
        <div class="hint" id="pximp-stat" style="min-height:20px"></div>
        <div class="pximp-result"><div class="hint">② 识别预览（下方可微调参数）</div><div id="pximp-result"></div></div>
        <div class="modal-foot">
          <button class="btn ghost" onclick="closeModal()">取消</button>
          <button class="btn primary" id="pximp-ok">识别并新建图解</button>
        </div>
      </div>`, true);

    const renderResult = () => {
      if (!cells || !stats) return;
      const step = 8;
      let rects = '';
      for (let r = 0; r < cells.length; r++) for (let c = 0; c < cells[r].length; c++) {
        const v = cells[r][c];
        if (v >= 0) rects += `<rect x="${c * step}" y="${r * step}" width="${step}" height="${step}" fill="${usedLegend[v].color}"/>`;
      }
      const swatches = usedLegend.map(col =>
        `<span title="${esc(col.label || '')}" style="display:inline-block;width:16px;height:16px;background:${col.color};border:1px solid #E7DBCC;border-radius:3px;margin:2px"></span>`).join('');
      $('#pximp-result').innerHTML = `<svg viewBox="0 0 ${stats.cols * step} ${stats.rows * step}" style="max-width:100%;height:auto;background:#FFFDF9;border:1px solid #E7DBCC;border-radius:6px">${rects}</svg>` +
        `<div style="margin-top:6px;font-size:12px;color:#8A7E72">图例（${usedLegend.length} 色）：${swatches}</div>`;
    };
    const analyze = () => {
      if (!img) return;
      const rows = Math.max(1, Math.min(80, +$('#pximp-rows').value || 16));
      const cols = Math.max(1, Math.min(80, +$('#pximp-cols').value || 16));
      const cell = Math.max(2, +$('#pximp-cell').value || 24);
      const ox = Math.max(0, +$('#pximp-ox').value || 0);
      const oy = Math.max(0, +$('#pximp-oy').value || 0);
      const cv = document.createElement('canvas');
      cv.width = img.naturalWidth; cv.height = img.naturalHeight;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, cv.width, cv.height).data;
      const sample = (x, y) => {
        x = Math.max(0, Math.min(cv.width - 1, Math.round(x)));
        y = Math.max(0, Math.min(cv.height - 1, Math.round(y)));
        const i = (y * cv.width + x) * 4;
        return [data[i], data[i + 1], data[i + 2], data[i + 3]];
      };
      cells = Array.from({ length: rows }, () => Array(cols).fill(-1));
      let blank = 0, far = 0, maxDist = 0;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const [R, G, B, A] = sample(ox + c * cell + cell / 2, oy + r * cell + cell / 2);
        if (A < 100 || (R > 244 && G > 242 && B > 238)) { blank++; continue; }
        const m = nearestSwatch([R, G, B], legend);
        if (m.dist > 90) far++;
        if (m.dist > maxDist) maxDist = m.dist;
        cells[r][c] = m.index;
      }
      // 图例压缩：只保留实际用到的颜色，重新映射索引（不自动填补未用色）
      const usedIdx = [...new Set(cells.flat().filter(v => v >= 0))].sort((a, b) => a - b);
      usedLegend = usedIdx.map(i => ({ ...legend[i] }));
      const remap = new Map(usedIdx.map((oldIdx, newIdx) => [oldIdx, newIdx]));
      cells = cells.map(row => row.map(v => v < 0 ? -1 : remap.get(v)));
      stats = { blank, far, maxDist: Math.round(maxDist), rows, cols, colorCount: usedIdx.length };
      $('#pximp-stat').innerHTML = `识别 ${rows}×${cols} 格：${usedIdx.length} 种颜色、空白 ${blank} 格` +
        (far ? `，<span style="color:#B08D80">${far} 格颜色偏差较大（已取最接近色）</span>` : '') +
        `。若对不齐，调整行列数 / 边距 / 格子大小。`;
      renderResult();
    };

    const loadImage = (f, label) => {
      if (!f || !/^image\//.test(f.type || '')) { alert('请选择图片文件（PNG/JPG）'); return; }
      const url = URL.createObjectURL(f);
      const im = new Image();
      im.onload = () => {
        img = im;
        $('#pximp-fname').textContent = label + `（${im.naturalWidth}×${im.naturalHeight}px）`;
        $('#pximp-img').src = url;
        $('#pximp-body').hidden = false;
        // 默认按本工作台导出格式估算：左右边距 26、格子 24、12 色图例三行
        const estCols = Math.max(1, Math.min(80, Math.round((im.naturalWidth - 52) / 24)));
        const estRows = Math.max(1, Math.min(80, Math.round((im.naturalHeight - 144) / 24)));
        $('#pximp-cols').value = estCols; $('#pximp-rows').value = estRows;
        analyze();
      };
      im.onerror = () => { alert('图片读取失败，请换一张 PNG/JPG 试试'); URL.revokeObjectURL(url); };
      im.src = url;
    };
    $('#pximp-file').onchange = (e) => {
      const f = e.target.files && e.target.files[0]; if (f) loadImage(f, f.name);
    };
    // Ctrl+V 粘贴图片（含截图）
    if (pixelImportPasteHandler) document.removeEventListener('paste', pixelImportPasteHandler);
    pixelImportPasteHandler = (e) => {
      if (!e.clipboardData || !e.clipboardData.items) return;
      for (const it of e.clipboardData.items) {
        if (it.type && /^image\//.test(it.type)) {
          const f = it.getAsFile();
          if (f) { e.preventDefault(); loadImage(f, '粘贴的图片'); }
          break;
        }
      }
    };
    document.addEventListener('paste', pixelImportPasteHandler);

    ['pximp-rows', 'pximp-cols', 'pximp-cell', 'pximp-ox', 'pximp-oy'].forEach(id =>
      $('#' + id).addEventListener('input', () => { if (img) analyze(); }));
    $('#pximp-ok').onclick = () => {
      if (!cells || !stats) { alert('请先选择或粘贴一张图片'); return; }
      const name = ($('#pximp-name').value || '').trim() || '导入的像素图解';
      const preset = {
        id: DB.uid('px'), name, rows: stats.rows, cols: stats.cols,
        cells: cells.map(row => row.slice()), legend: usedLegend.map(x => ({ ...x })),
        memo: '由 PNG 导入 · ' + new Date().toLocaleDateString()
      };
      closeModal();
      openPixelEditor(null, preset);
      toast('已识别为新图解，点「保存图解」才会入库（不覆盖已有图解）');
    };
  }

  /* ================= 页面4：线材 & 工具库存 ================= */
  function renderInventory(c) {
    const yarnRows = state.yarns.map(y => `<tr data-id="${y.id}">
      <td>${esc(y.name)}</td><td>${esc(y.weight) || '—'}</td><td>${esc(y.colorNo) || '—'}</td>
      <td>${esc(y.remaining) || '—'}</td><td>${esc(y.purchase) || '—'}</td>
      <td><button class="btn ghost sm" data-edit-y="1">编辑</button> <button class="btn danger sm" data-del-y="1">删</button></td>
    </tr>`).join('');
    const toolRows = state.tools.map(t => `<tr data-id="${t.id}">
      <td>${esc(t.type)}</td><td>${esc(t.size) || '—'}</td><td>${esc(t.status) || '—'}</td>
      <td><button class="btn ghost sm" data-edit-t="1">编辑</button> <button class="btn danger sm" data-del-t="1">删</button></td>
    </tr>`).join('');
    c.innerHTML = `
      <div class="page-head"><div><h1>线材 & 工具库存</h1><div class="page-sub">新建作品时可一键选用库内线材与钩针</div></div></div>

      <div class="inv-section">
        <div class="page-head" style="margin-bottom:8px"><h3 style="margin:0">🧵 线材库存</h3><button class="btn primary sm" id="btn-new-yarn">＋ 新增线材</button></div>
        <table class="inv-table"><thead><tr><th>名称</th><th>粗细型号</th><th>色号</th><th>剩余量</th><th>购买信息</th><th>操作</th></tr></thead>
        <tbody>${yarnRows || '<tr><td colspan="6" style="text-align:center;color:#8A7E72">暂无线材</td></tr>'}</tbody></table>
      </div>

      <div class="inv-section">
        <div class="page-head" style="margin-bottom:8px"><h3 style="margin:0">🪡 钩针 & 工具</h3><button class="btn primary sm" id="btn-new-tool">＋ 新增工具</button></div>
        <table class="inv-table"><thead><tr><th>类型</th><th>型号</th><th>状态</th><th>操作</th></tr></thead>
        <tbody>${toolRows || '<tr><td colspan="4" style="text-align:center;color:#8A7E72">暂无工具</td></tr>'}</tbody></table>
      </div>`;
    $('#btn-new-yarn').onclick = () => openYarnForm();
    $('#btn-new-tool').onclick = () => openToolForm();
    $$('[data-edit-y]').forEach(b => b.onclick = () => openYarnForm(b.closest('tr').dataset.id));
    $$('[data-del-y]').forEach(b => b.onclick = () => { const y = state.yarns.find(x => x.id === b.closest('tr').dataset.id); confirmDelete('线材', y.name, async () => { await DB.del('yarns', y.id); await refreshAll(); renderInventory($('#content')); }); });
    $$('[data-edit-t]').forEach(b => b.onclick = () => openToolForm(b.closest('tr').dataset.id));
    $$('[data-del-t]').forEach(b => b.onclick = () => { const t = state.tools.find(x => x.id === b.closest('tr').dataset.id); confirmDelete('工具', t.name || t.size, async () => { await DB.del('tools', t.id); await refreshAll(); renderInventory($('#content')); }); });
  }

  function openYarnForm(id) {
    const y = id ? state.yarns.find(x => x.id === id) : null;
    const v = (k) => y ? esc(y[k] || '') : '';
    openModal(`
      <div class="modal-head"><h2>${y ? '编辑线材' : '新增线材'}</h2><button class="icon-btn" onclick="closeModal()">✕</button></div>
      <div class="form-grid">
        <div class="field"><label>线材名称</label><input type="text" id="y-name" value="${v('name')}" placeholder="如：牛奶棉"></div>
        <div class="row2">
          <div class="field"><label>粗细型号</label><input type="text" id="y-weight" value="${v('weight')}" placeholder="如：5股 / 4ply"></div>
          <div class="field"><label>色号</label><input type="text" id="y-color" value="${v('colorNo')}" placeholder="如：#03 奶白"></div>
        </div>
        <div class="row2">
          <div class="field"><label>剩余量</label><input type="text" id="y-rem" value="${v('remaining')}" placeholder="如：3团 / 120g"></div>
          <div class="field"><label>购买信息</label><input type="text" id="y-buy" value="${v('purchase')}" placeholder="店铺 / 价格 / 日期"></div>
        </div>
      </div>
      <div class="modal-foot"><button class="btn ghost" onclick="closeModal()">取消</button><button class="btn primary" id="y-save">保存</button></div>`);
    $('#y-save').onclick = async () => {
      const name = $('#y-name').value.trim(); if (!name) { toast('请填写名称'); return; }
      const obj = { id: y ? y.id : DB.uid('yn'), name, weight: $('#y-weight').value, colorNo: $('#y-color').value, remaining: $('#y-rem').value, purchase: $('#y-buy').value, updatedAt: now() };
      if (!y) obj.createdAt = now();
      await DB.put('yarns', obj); await refreshAll(); closeModal(); renderInventory($('#content')); toast('已保存');
    };
  }

  function openToolForm(id) {
    const t = id ? state.tools.find(x => x.id === id) : null;
    const v = (k) => t ? esc(t[k] || '') : '';
    openModal(`
      <div class="modal-head"><h2>${t ? '编辑工具' : '新增工具'}</h2><button class="icon-btn" onclick="closeModal()">✕</button></div>
      <div class="form-grid">
        <div class="field"><label>类型</label><select id="t-type">${['钩针', '辅助工具'].map(x => `<option ${t && t.type === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div class="row2">
          <div class="field"><label>型号 / 尺寸</label><input type="text" id="t-size" value="${v('size')}" placeholder="如：2.5mm / 4.0mm"></div>
          <div class="field"><label>状态</label><input type="text" id="t-status" value="${v('status')}" placeholder="如：待用 / 弯曲"></div>
        </div>
      </div>
      <div class="modal-foot"><button class="btn ghost" onclick="closeModal()">取消</button><button class="btn primary" id="t-save">保存</button></div>`);
    $('#t-save').onclick = async () => {
      const size = $('#t-size').value.trim(); if (!size) { toast('请填写型号'); return; }
      const obj = { id: t ? t.id : DB.uid('tl'), type: $('#t-type').value, size, status: $('#t-status').value, updatedAt: now() };
      if (!t) obj.createdAt = now();
      await DB.put('tools', obj); await refreshAll(); closeModal(); renderInventory($('#content')); toast('已保存');
    };
  }

  /* ================= 页面5：计算器 ================= */
  function renderCalc(c) {
    const projOpts = state.projects.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
    c.innerHTML = `
      <div class="page-head"><div><h1>钩织工具计算器</h1><div class="page-sub">均匀加/减针 · 收口分配 · 环形针数校验 · 草稿可绑定作品</div></div></div>
      <div class="calc-tabs">
        <button class="chip active" data-ctab="inc">均匀加针</button>
        <button class="chip" data-ctab="dec">均匀减针</button>
        <button class="chip" data-ctab="round">环形针数校验</button>
        <button class="chip" data-ctab="close">收口方案</button>
      </div>
      <div id="calc-body"></div>`;
    $$('[data-ctab]').forEach(b => b.onclick = () => { $$('[data-ctab]').forEach(x => x.classList.remove('active')); b.classList.add('active'); renderCalcTab(b.dataset.ctab, projOpts); });
    renderCalcTab('inc', projOpts);
  }

  function renderCalcTab(tab, projOpts) {
    const body = $('#calc-body');
    let html = '';
    if (tab === 'inc') {
      html = `<div class="calc-card"><h3>均匀加针</h3>
        <div class="row3">
          <div class="field"><label>起始针数</label><input type="number" id="c-start" value="24" min="1"></div>
          <div class="field"><label>目标针数</label><input type="number" id="c-end" value="36" min="1"></div>
          <div class="field"><label>针法类型</label><select id="c-stitch"><option value="X">短针（X / V）</option><option value="T">中长针（T / TV）</option><option value="F">长针（F / FV）</option><option value="E">长长针（E / EV）</option></select></div>
        </div>
        <div class="field" style="max-width:280px"><label>绑定作品（可选）</label><select id="c-proj"><option value="">不绑定</option>${projOpts}</select></div>
        <button class="btn primary" id="c-run">计算均匀加针</button>
        <div id="c-out"></div></div>`;
    } else if (tab === 'dec') {
      html = `<div class="calc-card"><h3>均匀减针</h3>
        <div class="row3">
          <div class="field"><label>起始针数</label><input type="number" id="c-start" value="36" min="1"></div>
          <div class="field"><label>目标针数</label><input type="number" id="c-end" value="24" min="0"></div>
          <div class="field"><label>针法类型</label><select id="c-stitch"><option value="X">短针（X / A）</option><option value="T">中长针（T / TA）</option><option value="F">长针（F / FA）</option><option value="E">长长针（E / EA）</option></select></div>
        </div>
        <div class="field" style="max-width:280px"><label>绑定作品（可选）</label><select id="c-proj"><option value="">不绑定</option>${projOpts}</select></div>
        <button class="btn primary" id="c-run">计算均匀减针</button>
        <div id="c-out"></div></div>`;
    } else if (tab === 'round') {
      html = `<div class="calc-card"><h3>环形总针数校验</h3>
        <div class="row3">
          <div class="field"><label>每组针数</label><input type="number" id="c-pg" value="6" min="1"></div>
          <div class="field"><label>重复组数</label><input type="number" id="c-rp" value="6" min="1"></div>
          <div class="field"><label>绑定作品（可选）</label><select id="c-proj"><option value="">不绑定</option>${projOpts}</select></div>
        </div>
        <button class="btn primary" id="c-run">校验</button>
        <div id="c-out"></div></div>`;
    } else if (tab === 'close') {
      html = `<div class="calc-card"><h3>收口方案（镂空 / 锁针长针组合）</h3>
        <div class="row3">
          <div class="field"><label>总针数</label><input type="number" id="c-total" value="30" min="1"></div>
          <div class="field"><label>收口孔数</label><input type="number" id="c-holes" value="6" min="1"></div>
          <div class="field"><label>收口类型</label><select id="c-mode"><option value="ch">锁针镂空收口</option><option value="dc">锁针长针组合收口</option></select></div>
        </div>
        <div class="field"><label>绑定作品（可选）</label><select id="c-proj"><option value="">不绑定</option>${projOpts}</select></div>
        <button class="btn primary" id="c-run">生成收口方案</button>
        <div id="c-out"></div></div>`;
    }
    body.innerHTML = html;

    $('#c-run').onclick = async () => {
      let r;
      if (tab === 'inc') r = Calc.evenIncrease($('#c-start').value, $('#c-end').value, ($('#c-stitch') || {}).value || 'X');
      else if (tab === 'dec') r = Calc.evenDecrease($('#c-start').value, $('#c-end').value, ($('#c-stitch') || {}).value || 'X');
      else if (tab === 'round') r = Calc.roundValidate($('#c-pg').value, $('#c-rp').value);
      else if (tab === 'close') r = Calc.closing($('#c-total').value, $('#c-holes').value, $('#c-mode').value);
      const out = $('#c-out');
      if (!r.ok) { out.innerHTML = `<div class="calc-result"><span style="color:#c4564f">⚠️ ${r.msg}</span></div>`; return; }
      out.innerHTML = `<div class="calc-result">
        <h4>${r.type}</h4>
        <div class="big">${r.summary}</div>
        <div class="pattern">${esc(r.compact)}</div>
        ${r.patternSym ? `<div class="pattern-sym-block">
          <div class="ps-label">示例钩织方案（符号 + 文字）</div>
          <div class="ps-sym">${esc(r.patternSym)}</div>
          <div class="ps-text">${esc(r.patternText)}</div>
          <div class="ps-legend">${esc(r.legend)}</div>
        </div>` : ''}
        <ol>${(r.steps || []).map(x => `<li>${esc(x)}</li>`).join('')}</ol>
        <button class="btn sage sm" id="c-save-draft">💾 保存草稿并绑定作品</button>
      </div>`;
      $('#c-save-draft').onclick = async () => {
        const pid = $('#c-proj').value;
        const draft = { id: DB.uid('cd'), projectId: pid, type: r.type, params: JSON.stringify(r), result: r.summary + ' | ' + r.compact, createdAt: now(), updatedAt: now() };
        await DB.put('calcDrafts', draft);
        if (pid) {
          const p = state.projects.find(x => x.id === pid);
          if (p) { p.calcDraftId = draft.id; await DB.put('projects', p); }
        }
        await refreshAll(); toast(pid ? '已保存并绑定作品' : '草稿已保存');
      };
    };
  }

  /* ================= 助理 ================= */
  const WELCOME_MSG = `<div class="msg bot">嗨～我是你的钩织小助理 🧶<br>可以帮你<b>解释针法符号</b>、<b>算均匀加/减针</b>、<b>分配收口孔</b>。<br>试试：<br>· 解释 X<br>· 从6针加到24针<br>· 均匀减针 12 到 6</div>`;

  let assistantReady = false;
  function ensureAssistant() {
    if (assistantReady) return;
    assistantReady = true;
    $('#assistant-body').innerHTML = WELCOME_MSG;
    $('#assistant-send').onclick = sendAssistant;
    $('#assistant-text').addEventListener('keydown', e => { if (e.key === 'Enter') sendAssistant(); });
  }
  function toggleAssistant() {
    ensureAssistant();
    const panel = $('#assistant-panel');
    panel.hidden = !panel.hidden;
  }
  async function sendAssistant() {
    ensureAssistant();
    const inp = $('#assistant-text'); const text = inp.value.trim(); if (!text) return;
    const body = $('#assistant-body');
    body.innerHTML += `<div class="msg me">${esc(text)}</div>`;
    inp.value = '';
    const res = await Assistant.handle(text);
    body.innerHTML += `<div class="msg bot">${res.html}</div>`;
    body.scrollTop = body.scrollHeight;
  }
  // 启动时即绑定，确保即使面板被意外显示也能正常发送/输入
  ensureAssistant();
  $('#btn-assistant').onclick = toggleAssistant;
  const closeAssistant = (e) => {
    if (e) e.stopPropagation();
    $('#assistant-panel').hidden = true;
  };
  $('#assistant-close').onclick = closeAssistant;
  // 点击面板外部关闭
  document.addEventListener('click', (e) => {
    const p = $('#assistant-panel');
    if (!p.hidden && !p.contains(e.target) && !e.target.closest('#btn-assistant')) closeAssistant(e);
  });
  // Esc 关闭
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#assistant-panel').hidden) closeAssistant(e);
  });

  /* ================= 页面7：使用指南（分享给新朋友） ================= */
  function renderGuide(c) {
    const feature = (icon, title, desc, color) => `
      <div class="guide-feat" style="--fc:${color}">
        <div class="gf-icon">${icon}</div>
        <div><h4>${title}</h4><p>${desc}</p></div>
      </div>`;
    const mod = (icon, title, desc, tags, color) => `
      <div class="guide-mod" style="--mc:${color}">
        <div class="gm-top"><span class="gm-icon">${icon}</span><h4>${title}</h4></div>
        <p>${desc}</p>
        <div class="gm-tags">${tags.map(t => `<span>${t}</span>`).join('')}</div>
      </div>`;
    c.innerHTML = `
      <div class="guide-wrap">
        <section class="guide-hero">
          <div class="gh-emoji">🧶</div>
          <h1>欢迎来到钩织手作工作台</h1>
          <p class="gh-lead">一个专为钩织爱好者打造的私人小窝。把作品、针法、图解、线材和计算，安安静静地收在同一个地方——打开就能用，不需要注册，也不打扰你。</p>
          <div class="gh-badges">
            <span>🏠 数据只属于你</span><span>🌿 永久免费</span><span>⚡ 打开即用</span><span>📱 电脑手机都能用</span>
          </div>
          <button class="btn primary" data-goto="archive">开始记录第一件作品 →</button>
        </section>

        <section class="guide-sec">
          <h2>🌿 这是一个怎样的工具</h2>
          <div class="grid cols-2">
            ${feature('🔒', '完全私人', '没有账号、没有上传。你录入的一切都只存在你自己的浏览器里，别人打不开、也看不到。', 'var(--rose)')}
            ${feature('🌐', '随处可用', '这是一个网页，电脑、手机、平板打开同一个网址就能用；托管在 GitHub Pages，长期稳定、不会休眠。', 'var(--sage)')}
            ${feature('🧶', '为钩织而生', '从作品进度到针法速查、从符号图解到加针计算，都是围绕钩织的真实场景设计的。', 'var(--lav)')}
            ${feature('🎨', '温柔又好用', '莫兰迪配色、卡片式布局，把琐碎的记录变成一件舒服的小事。', 'var(--butter)')}
          </div>
        </section>

        <section class="guide-sec">
          <h2>🧰 六个板块，一站搞定</h2>
          <div class="grid cols-2">
            ${mod('📚', '作品档案库', '记录每一件手作：状态、用线、钩针、尺寸、进度与灵感。支持成品照片和参考图解，还能直接 Ctrl+V 粘贴图片；钩织步骤自动编号，贴张图解截图可用 OCR 一键转文字。', ['进度追踪', '图片粘贴', 'OCR 识别', '草稿自动保存'], 'var(--rose)')}
            ${mod('🧷', '针法库', '33 个中式针法符号，每个都配了日式图解符号，两种符号并列、随时切换。点开即看详细说明和钩织小贴士。', ['文字符号', '图形符号', '速查', '可自定义'], 'var(--sage)')}
            ${mod('✏️', '图纸图解', '自定义行列的方格图解，画针法符号、做标注；文字与图形两种符号体系随意切换，导出 PNG 带走。', ['行列自定义', '双符号', '标注', 'PNG 导出'], 'var(--lav)')}
            ${mod('🟩', '像素图解', '为蕾丝线和像素花样准备的莫兰迪色格。12 色可改针法含义、拖拽涂色、带行列号导出 PNG，还能把 PNG 或截图反向识别成格子。', ['12 色莫兰迪', '拖拽涂色', 'PNG 导出', '反向导入'], 'var(--sky)')}
            ${mod('🧺', '线材 & 工具', '盘点你的毛线库存（型号、色号、剩余量）和工具清单，开工前一眼看清手里有什么。', ['线材库存', '工具清单', '色号管理'], 'var(--butter)')}
            ${mod('🧮', '计算器', '均匀加针 / 减针一算就有：选好针法，直接给出「符号方案 + 文字说明」，例如 24 针加到 36 针短针 → 12 × ( X, V )，照着钩就行。', ['加减针', '圈数收口', '符号方案'], 'var(--rose)')}
          </div>
        </section>

        <section class="guide-sec">
          <h2>💬 还有个贴心的钩织助理</h2>
          <div class="guide-assistant">
            <div class="ga-bubble">🧶 你好呀！我是你的钩织小助手～</div>
            <p>点右上角的「💬 助理」，可以问它针法是什么意思、帮你算针数。比如输入「解释 X」「从 6 针均匀加到 24 针」，它会照着你针法库里的符号来回答。遇到不懂的，随时问一句就好。</p>
            <button class="btn ghost sm" id="gd-try-assistant">试着呼叫助理</button>
          </div>
        </section>

        <section class="guide-sec">
          <h2>🚀 三步轻松上手</h2>
          <div class="guide-steps">
            <div class="gs"><span class="gs-num">1</span><div><h4>先建一件作品</h4><p>去「作品档案库」点「＋ 新建作品」，写下名字、用线和想法，开始记录。</p></div></div>
            <div class="gs"><span class="gs-num">2</span><div><h4>边钩边查边记</h4><p>不懂的针法去「针法库」查；要画花样用「图纸图解」或「像素图解」；加减针让「计算器」帮你算。</p></div></div>
            <div class="gs"><span class="gs-num">3</span><div><h4>记得定期备份</h4><p>点右上角「⬇ 备份」导出一份 JSON 存到电脑。换设备或清缓存前导出，数据就永远丢不了。</p></div></div>
          </div>
        </section>

        <section class="guide-sec guide-safety">
          <h2>🔒 关于你的数据，请花一分钟看看</h2>
          <div class="guide-callout">
            <p><b>你的数据存在哪里？</b><br>全部存在<b>你当前使用的浏览器本地</b>（IndexedDB），不会上传到任何服务器。所以这个网址可以放心分享给朋友——每个人看到的都是<b>自己独立的数据空间</b>，互相看不到、也不受影响。</p>
            <p><b>换设备 / 换浏览器会怎样？</b><br>数据按「网址 + 浏览器 + 设备」隔离，换一台设备就看不到原来的记录了。这不是丢数据，而是它留在原来的浏览器里。</p>
            <p><b>怎么把数据带过去？</b><br>① 在原来的设备点「⬇ 备份 → 导出 JSON」；② 在新设备打开同一个网址，点「⬆ 导入 JSON 恢复」。就这样，作品、图解、库存全部回来。</p>
            <p class="gc-tip">💡 养成习惯：每次记录告一段落，就导出一份 JSON 存好。这是跟网址、设备都无关的终极保险。导入会覆盖当前数据，导入前记得先备份哦。</p>
          </div>
        </section>

        <section class="guide-sec">
          <h2>❓ 常见问题</h2>
          <div class="guide-faq">
            <details><summary>把这个网址发给朋友，他们会看到我的作品吗？</summary><p>不会。数据只存在各自的浏览器里，朋友打开是全新的空白工作台，你的记录他看不见，他的也影响不到你。</p></details>
            <details><summary>我需要注册账号或付费吗？</summary><p>完全不需要。这是一个免费的网页工具，打开就能用，没有账号体系。</p></details>
            <details><summary>手机上能用吗？</summary><p>能。电脑、手机、平板打开同一个网址都可以用。注意手机和电脑的数据是分开的，需要靠 JSON 备份来同步。</p></details>
            <details><summary>不小心清除了浏览器数据怎么办？</summary><p>如果之前导出过 JSON 备份，打开网页点「导入 JSON 恢复」就能找回。所以强烈建议定期备份。</p></details>
            <details><summary>图解里的针法符号可以改吗？</summary><p>可以。针法库和像素图解的图例都支持自定义，你可以按自己的习惯来设置。</p></details>
          </div>
        </section>

        <div class="guide-foot">🧶 愿你每一针，都钩得开心 · 钩织手作工作台</div>
      </div>`;

    $$('[data-goto]', c).forEach(b => b.onclick = () => go(b.dataset.goto));
    $('#gd-try-assistant').onclick = () => { $('#btn-assistant').click(); };
  }

  /* ================= 导出备份 ================= */
  $('#btn-export').onclick = () => {
    openModal(`
      <div class="modal-head"><h2>备份与恢复</h2><button class="icon-btn" onclick="closeModal()">✕</button></div>
      <p style="color:#8A7E72;font-size:13.5px">建议定期导出，防止数据丢失。Excel(.xls) 可直接用表格软件打开；JSON 为完整备份（含图片），可用于跨设备恢复。导入会<b>覆盖</b>当前全部数据。</p>
      <div class="modal-foot">
        <button class="btn sage" id="exp-xls">⬇ 导出 Excel(.xls)</button>
        <button class="btn lav" id="exp-json">⬇ 导出 JSON</button>
        <button class="btn butter" id="imp-json">⬆ 导入 JSON 恢复</button>
        <input type="file" id="imp-file" accept="application/json,.json" hidden>
      </div>`);
    $('#exp-xls').onclick = () => { exportXLS(); closeModal(); };
    $('#exp-json').onclick = () => { exportJSON(); closeModal(); };
    $('#imp-json').onclick = () => $('#imp-file').click();
    $('#imp-file').onchange = async (e) => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      if (!confirm('导入将覆盖当前全部数据，确定继续？建议先导出当前备份。')) return;
      try {
        const text = await f.text();
        const data = JSON.parse(text);
        const keys = ['projects', 'stitches', 'diagrams', 'pixels', 'yarns', 'tools', 'calcDrafts'];
        for (const k of keys) {
          await DB.clear(k);
          for (const item of (data[k] || [])) await DB.put(k, item);
        }
        await refreshAll(); closeModal(); go('archive'); showSafetyBanner(); toast('已从备份恢复');
      } catch (err) { alert('导入失败：' + err.message); }
    };
  };

  function tableToRows(title, headers, rows) {
    let h = `<h3 style="margin:14px 0 4px;color:#D98B83">${title}</h3><table border="1" cellspacing="0" cellpadding="6" style="border-collapse:collapse;width:100%;font-size:12px">`;
    h += '<tr style="background:#F3E9DC">' + headers.map(x => `<th>${esc(x)}</th>`).join('') + '</tr>';
    h += rows.map(r => '<tr>' + r.map(x => `<td>${esc(x)}</td>`).join('') + '</tr>').join('');
    return h + '</table>';
  }

  function exportXLS() {
    const sections = [];
    sections.push(tableToRows('作品档案库', ['名称', '状态', '开工', '完成', '尺寸', '线材', '色号', '用量', '钩针', '进度', '灵感'],
      state.projects.map(p => [p.name, p.status, fmtDate(p.startDate), fmtDate(p.endDate), p.size, p.yarnModel, p.colorNo, p.yarnUsage, p.hookSize, (p.progressCurrent || 0) + '/' + (p.progressTotal || 0) + (p.progressUnit || ''), p.inspiration])));
    sections.push(tableToRows('针法库', ['符号', '名称', '说明', '提示'],
      state.stitches.map(s => [s.symbol, s.name, s.instruction, s.tip])));
    sections.push(tableToRows('图纸图解', ['名称', '模式', '行×列', '关联作品'],
      state.diagrams.map(d => [d.name, d.mode === 'round' ? '圈钩' : '片钩', d.rows + '×' + d.cols, d.linkedProjectId])));
    sections.push(tableToRows('像素图解', ['名称', '行×列', '图例', '备注'],
      state.pixels.map(p => [p.name, p.rows + '×' + p.cols, (p.legend || []).map((x, i) => (x.label || i + 1) + '=' + x.color).join('；'), p.memo])));
    sections.push(tableToRows('线材库存', ['名称', '型号', '色号', '剩余', '购买'],
      state.yarns.map(y => [y.name, y.weight, y.colorNo, y.remaining, y.purchase])));
    sections.push(tableToRows('工具库存', ['类型', '型号', '状态'],
      state.tools.map(t => [t.type, t.size, t.status])));
    sections.push(tableToRows('计算草稿', ['类型', '结果', '绑定作品'],
      state.drafts.map(d => [d.type, d.result, d.projectId])));
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="UTF-8"></head><body>${sections.join('')}</body></html>`;
    downloadBlob(new Blob(['﻿' + html], { type: 'application/vnd.ms-excel' }), '钩织工作台备份.xls');
    toast('Excel 已导出');
  }

  function exportJSON() {
    const data = {
      exportedAt: new Date().toISOString(), app: '钩织手作工作台',
      projects: state.projects, stitches: state.stitches, diagrams: state.diagrams, pixels: state.pixels,
      yarns: state.yarns, tools: state.tools, calcDrafts: state.drafts
    };
    localStorage.setItem('hb_exported', '1');
    downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), '钩织工作台备份.json');
    toast('JSON 已导出');
  }

  /* ================= 数据安全提示条 ================= */
  function closeBanner() { const b = document.getElementById('safe-banner'); if (b) b.hidden = true; }
  function showSafetyBanner() {
    const b = document.getElementById('safe-banner'); if (!b) return;
    const usedBefore = localStorage.getItem('hb_used_before') === '1';
    const hasExported = localStorage.getItem('hb_exported') === '1';
    if (state.projects.length === 0 && usedBefore) {
      b.className = 'safe-banner warn';
      b.innerHTML = `⚠️ 这是一个新地址，你之前的作品可能不在这里。若导出过 JSON 备份，<button class="link-btn" id="sb-import">点此导入恢复</button>；若没备份且旧链接还能开，请先去旧链接导出。` +
        `<button class="sb-close" title="不再提醒">✕</button>`;
      b.hidden = false;
      const ib = document.getElementById('sb-import');
      if (ib) ib.onclick = () => { closeBanner(); $('#btn-export').click(); };
    } else if (state.projects.length > 0 && !hasExported) {
      b.className = 'safe-banner info';
      b.innerHTML = `💡 你的 ${state.projects.length} 个作品已存在本浏览器。建议<button class="link-btn" id="sb-export">导出一份 JSON 备份</button>到电脑，换链接 / 换设备都不怕丢。` +
        `<button class="sb-close" title="不再提醒">✕</button>`;
      b.hidden = false;
      const eb = document.getElementById('sb-export');
      if (eb) eb.onclick = () => { localStorage.setItem('hb_exported', '1'); closeBanner(); $('#btn-export').click(); };
    } else {
      b.hidden = true;
    }
    const x = b.querySelector('.sb-close');
    if (x) x.onclick = closeBanner;
  }

  function downloadBlob(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /* ================= 工具函数 ================= */
  function fileToDataURL(input) {
    return new Promise((resolve) => {
      const f = input.files && input.files[0]; if (!f) return resolve('');
      const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => resolve(''); r.readAsDataURL(f);
    });
  }
  async function confirmDelete(type, name, onOk) {
    if (confirm(`确定删除${type}「${name}」吗？此操作不可撤销。`)) { await onOk(); }
  }

  /* ================= 初始化 ================= */
  (async function init() {
    await DB.open();
    await DB.ensureStitchLibrary();
    await refreshAll();
    go('archive');
    showSafetyBanner();
    // 暴露给内联 onclick
    window.closeModal = closeModal;
  })();
})();
