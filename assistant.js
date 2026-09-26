/* ===== 内置助理：针法解释 + 算针路由 ===== */
const Assistant = (function () {
  // 尝试从文本解析“从X加到Y / X到Y均匀加针”
  function parseCalc(text) {
    const t = text.replace(/[，。、\s]/g, '');
    let m = t.match(/从(\d+)针?加到(\d+)/) || t.match(/(\d+)加到(\d+)/) || t.match(/(\d+)到(\d+)均匀加针/);
    if (m) return { kind: 'inc', a: +m[1], b: +m[2] };
    m = t.match(/从(\d+)针?减到(\d+)/) || t.match(/(\d+)减到(\d+)/) || t.match(/(\d+)到(\d+)均匀减针/);
    if (m) return { kind: 'dec', a: +m[1], b: +m[2] };
    m = t.match(/(\d+)针.*?(\d+)组/) || t.match(/每组(\d+).*?(\d+)组/);
    return null;
  }

  async function handle(text) {
    text = (text || '').trim();
    if (!text) return { role: 'bot', html: '想算针还是查针法？试试：“解释 X”、“从6针加到24针”、“均匀减针 12 到 6”。' };

    // 算针
    const p = parseCalc(text);
    if (p) {
      const r = p.kind === 'inc' ? Calc.evenIncrease(p.a, p.b) : Calc.evenDecrease(p.a, p.b);
      if (r.ok) {
        return { role: 'bot', html: `<b>${r.type}：${r.start} → ${r.end}</b><br>${r.summary}<br><span class="pattern">${r.compact}\n${r.detail}</span>` };
      }
      return { role: 'bot', html: '⚠️ ' + r.msg };
    }

    // 解释针法：匹配符号或名称
    const all = await DB.getAll('stitches');
    const t = text.replace(/[，。、\s]/g, '');
    let hit = all.find(s => t.includes(s.symbol) || t.includes(s.name) || t.toLowerCase().includes(s.symbol.toLowerCase()));
    if (!hit) {
      // 模糊：含“锁针/短针…”等
      hit = all.find(s => s.name.length >= 2 && t.includes(s.name.slice(0, 2)));
    }
    if (hit) {
      return {
        role: 'bot',
        html: `<b>${hit.symbol} · ${hit.name}</b><br>${hit.instruction}<br><span style="color:#8A7E72;font-size:12.5px">💡 ${hit.tip}</span>`
      };
    }

    if (/收口|镂空|孔/.test(text)) {
      return { role: 'bot', html: '收口算针可以打开「🧮 计算器」→ 收口方案，输入总针数和孔数，助理会帮你均匀分配锁针/长针组合孔位～' };
    }
    return {
      role: 'bot',
      html: '我是你的钩织小助理 🧶 可以：<br>· 解释针法符号（如“解释 X”）<br>· 算均匀加/减针（如“从6加到24”）<br>· 引导你用计算器做收口、校验针数'
    };
  }

  return { handle };
})();
