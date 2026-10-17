/* ===== 图形编织符号（日式图解风格，与文字符号并列） =====
   每个针法符号由几何元素描述（viewBox 0 0 24 24）：
   - {d:'M..'}           线条（stroke）
   - {circle:{cx,cy,r,fill}}  圆（fill=true 时实心）
   - {ellipse:{cx,cy,rx,ry}}  椭圆
   同一份数据同时用于 SVG 渲染（Glyph.svg）与 PNG 导出（Glyph.paint）。
   自定义针法若无对应图形，Glyph.has 返回 false，界面回退为文字符号。 */
const Glyph = (function () {
  /* ---- 参数化：单针（短针=叉；中长针/长针/长长针=竖杆+横杠） ---- */
  const BAR_LEVELS = { t: [6], f: [6, 10.5], e: [6, 9.5, 13] };
  const BAR_HALF = 2.75;

  function single(h) {
    if (h === 'x') return [{ d: 'M8,7.5 L16,15.5' }, { d: 'M16,7.5 L8,15.5' }];
    const els = [{ d: 'M12,6 L12,20' }];
    (BAR_LEVELS[h] || []).forEach(y => els.push({ d: `M${12 - BAR_HALF},${y} L${12 + BAR_HALF},${y}` }));
    return els;
  }

  /* ---- 参数化：并针/加针（inc=底部张开 dec=顶部并拢 w/m=三针） ---- */
  const ARMS = {
    inc: [{ x1: 12, y1: 19, x2: 7, y2: 6 }, { x1: 12, y1: 19, x2: 17, y2: 6 }],
    dec: [{ x1: 7, y1: 20, x2: 12, y2: 6 }, { x1: 17, y1: 20, x2: 12, y2: 6 }],
    w:   [{ x1: 12, y1: 19, x2: 5, y2: 6 }, { x1: 12, y1: 19, x2: 12, y2: 6 }, { x1: 12, y1: 19, x2: 19, y2: 6 }],
    m:   [{ x1: 5, y1: 20, x2: 12, y2: 6 }, { x1: 12, y1: 20, x2: 12, y2: 6 }, { x1: 19, y1: 20, x2: 12, y2: 6 }]
  };

  function armX(arm, y) {
    const t = (y - arm.y1) / (arm.y2 - arm.y1);
    return arm.x1 + (arm.x2 - arm.x1) * t;
  }

  function joined(h, kind) {
    const arms = ARMS[kind];
    const els = arms.map(a => ({ d: `M${a.x1},${a.y1} L${a.x2},${a.y2}` }));
    if (h !== 'x') {
      (BAR_LEVELS[h] || []).forEach(y => arms.forEach(a => {
        const x = armX(a, y);
        els.push({ d: `M${(x - BAR_HALF).toFixed(2)},${y} L${(x + BAR_HALF).toFixed(2)},${y}` });
      }));
    }
    return els;
  }

  /* ---- 特殊符号手绘 ---- */
  function popcorn() {
    const els = [{ circle: { cx: 12, cy: 12, r: 1.8, fill: true } }];
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 2;
      els.push({ d: `M${(12 + 4 * Math.cos(a)).toFixed(2)},${(12 + 4 * Math.sin(a)).toFixed(2)} L${(12 + 8.5 * Math.cos(a)).toFixed(2)},${(12 + 8.5 * Math.sin(a)).toFixed(2)}` });
    }
    return els;
  }

  const CROSS = [{ d: 'M8,7.5 L16,15.5' }, { d: 'M16,7.5 L8,15.5' }];

  const SPECIAL = {
    CH:  [{ ellipse: { cx: 12, cy: 12, rx: 4.5, ry: 6.5 } }],
    SL:  [{ circle: { cx: 12, cy: 12, r: 4, fill: true } }],
    K:   [{ circle: { cx: 12, cy: 12, r: 5.5 } }, { d: 'M8.4,15.6 L15.6,8.4' }],
    BLO: CROSS.concat([{ d: 'M5.5,5 Q12,1.8 18.5,5' }]),
    FLO: CROSS.concat([{ d: 'M5.5,19 Q12,22.2 18.5,19' }]),
    G:   popcorn(),
    Q:   [{ circle: { cx: 12, cy: 14, r: 5.5 } }, { d: 'M8.2,10.8 L12,3' }, { d: 'M15.8,10.8 L12,3' }],
    N:   CROSS.concat([{ circle: { cx: 12, cy: 12, r: 8.5 } }]),
    NX:  CROSS.concat([{ d: 'M12,16.5 Q12,21.5 7.5,21' }]),
    WX:  CROSS.concat([{ d: 'M12,16.5 Q12,21.5 16.5,21' }]),
    NT:  single('t').concat([{ d: 'M12,20 Q12,22.6 8,22.4' }]),
    WT:  single('t').concat([{ d: 'M12,20 Q12,22.6 16,22.4' }]),
    NF:  single('f').concat([{ d: 'M12,20 Q12,22.6 8,22.4' }])
  };

  /* ---- 组合：文字符号 → 图形元素 ---- */
  const KIND = { V: 'inc', A: 'dec', W: 'w', M: 'm' };

  function build(sym) {
    if (SPECIAL[sym]) return SPECIAL[sym];
    const m = sym.match(/^(T|F|E|X)(V|A|W|M)$/);
    if (m) {
      const h = m[1] === 'X' ? 'x' : m[1].toLowerCase();
      return joined(h, KIND[m[2]]);
    }
    if (KIND[sym]) return joined('x', KIND[sym]); // V/A/W/M：短针类加/减针
    if (/^(T|F|E)$/.test(sym)) return single(sym.toLowerCase());
    if (sym === 'X') return single('x');
    return null; // 无对应图形（自定义针法）
  }

  const cache = {};
  function els(sym) {
    if (!(sym in cache)) cache[sym] = build(sym);
    return cache[sym];
  }
  function has(sym) { return !!els(sym); }

  /* ---- SVG 渲染 ---- */
  function svg(sym, size, cls) {
    const list = els(sym);
    if (!list) return '';
    size = size || 26;
    const parts = list.map(e => {
      if (e.d !== undefined) return `<path d="${e.d}"${e.dash ? ' stroke-dasharray="2.5 2.5"' : ''}/>`;
      if (e.circle) return `<circle cx="${e.circle.cx}" cy="${e.circle.cy}" r="${e.circle.r}"${e.circle.fill ? ' fill="currentColor" stroke="none"' : ''}/>`;
      if (e.ellipse) return `<ellipse cx="${e.ellipse.cx}" cy="${e.ellipse.cy}" rx="${e.ellipse.rx}" ry="${e.ellipse.ry}"/>`;
      return '';
    }).join('');
    return `<svg class="glyph ${cls || ''}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${parts}</svg>`;
  }

  /* ---- Canvas 绘制（用于图解导出 PNG） ---- */
  function paint(ctx, sym, cx, cy, size, color) {
    const list = els(sym);
    if (!list) return false;
    ctx.save();
    ctx.translate(cx - size / 2, cy - size / 2);
    ctx.scale(size / 24, size / 24);
    ctx.strokeStyle = color; ctx.fillStyle = color;
    ctx.lineWidth = 1.7; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.setLineDash([]);
    for (const e of list) {
      if (e.d !== undefined) {
        ctx.setLineDash(e.dash ? [2.5, 2.5] : []);
        ctx.stroke(new Path2D(e.d));
      } else if (e.circle) {
        ctx.beginPath();
        ctx.arc(e.circle.cx, e.circle.cy, e.circle.r, 0, Math.PI * 2);
        if (e.circle.fill) ctx.fill(); else ctx.stroke();
      } else if (e.ellipse) {
        ctx.beginPath();
        ctx.ellipse(e.ellipse.cx, e.ellipse.cy, e.ellipse.rx, e.ellipse.ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
    return true;
  }

  return { svg, paint, has };
})();
