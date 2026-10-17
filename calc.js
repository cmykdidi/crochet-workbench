/* ===== 钩织计算器算法 ===== */
const Calc = (function () {
  const plural = (n, w) => `${n}${w}`;

  // 针法符号映射：基针 → 加针 / 减针符号
  const STITCH_MAP = {
    X: { name: '短针',   base: 'X',  inc: 'V',  dec: 'A'  },
    T: { name: '中长针', base: 'T',  inc: 'TV', dec: 'TA' },
    F: { name: '长针',   base: 'F',  inc: 'FV', dec: 'FA' },
    E: { name: '长长针', base: 'E',  inc: 'EV', dec: 'EA' }
  };

  // 由分组参数生成「符号方案 + 文字说明 + 图例」
  // g: 每组操作前的基础针数；r: 间隔为 g+1 的组数；nOp: 操作(加/减针)总次数
  function buildScheme(g, r, nOp, baseSym, opSym, opName, baseName, start, end, verb) {
    const unitInner = (cnt) => (cnt > 0 ? `${baseSym}${cnt > 1 ? '×' + cnt : ''}, ` : '') + opSym;
    let sym;
    if (r === 0) {
      sym = `${nOp} × ( ${unitInner(g)} )`;
    } else {
      sym = `${nOp - r} × ( ${unitInner(g)} )，` + (r > 0 ? `${r} × ( ${unitInner(g + 1)} )` : '');
    }
    let text;
    if (r === 0) {
      text = `重复 ${nOp} 次「${g > 0 ? g + ' 针' + baseName + '，' : ''}1 次${opName}（${opSym}）」，共${verb} ${nOp} 针，由 ${start} 针${verb === '加' ? '增至' : '减至'} ${end} 针。`;
    } else {
      text = `主要重复 ${nOp - r} 次「${g > 0 ? g + ' 针' + baseName + '，' : ''}1 次${opName}（${opSym}）」；另有 ${r} 次「${(g + 1)} 针${baseName}，1 次${opName}（${opSym}）」，共${verb} ${nOp} 针，由 ${start} 针${verb === '加' ? '增至' : '减至'} ${end} 针。`;
    }
    const legend = `${baseSym}＝${baseName}（占 1 针）　${opSym}＝${opName}（同一针目钩 2 针，${verb === '加' ? '该处 +1 针' : '2 针并作 1 针'}）`;
    return { sym, text, legend };
  }

  // 均匀加针：将起始 S 个针目，均匀插入 inc 次加针
  function evenIncrease(start, end, stitchType) {
    start = Math.round(+start); end = Math.round(+end);
    if (!start || !end || start <= 0 || end <= 0) return { ok: false, msg: '请输入大于 0 的针数' };
    if (end <= start) return { ok: false, msg: '目标针数需大于起始针数' };
    const inc = end - start;
    const st = STITCH_MAP[stitchType] || STITCH_MAP.X;
    const opName = st.name + '加针';
    const nBase = start - inc;                 // 作为“基础针”的针目数
    const g = Math.floor(nBase / inc);         // 每组加针前的基础针数
    const r = nBase % inc;                     // 间隔为 g+1 的组数
    const sch = buildScheme(g, r, inc, st.base, st.inc, opName, st.name, start, end, '加');
    const compact = `（${st.base}×${g}${st.inc}）×${inc} 次` + (r ? `，（${st.base}×${g + 1}${st.inc}）×${r} 次` : '');
    const steps = [
      `将起始的 ${start} 个针目，均匀插入 ${inc} 次${opName}（${st.inc}）`,
      `每 ${g} 个基础针目后做 1 次${opName}` + (r ? `，其中 ${r} 处间隔为 ${g + 1} 个` : ''),
      `合计 ${start} 针目 → ${end} 针（均匀加 ${inc} 针）`
    ];
    return { ok: true, type: '均匀加针', inc, start, end, stitch: st, stitchName: st.name,
      compact, steps, summary: `${start} 针均匀加至 ${end} 针`,
      patternSym: sch.sym, patternText: sch.text, legend: sch.legend };
  }

  // 均匀减针：D=S-E 次减针，均匀分布在 S 针中
  function evenDecrease(start, end, stitchType) {
    start = Math.round(+start); end = Math.round(+end);
    if (!start || !end || start <= 0 || end <= 0) return { ok: false, msg: '请输入大于 0 的针数' };
    if (end >= start) return { ok: false, msg: '目标针数需小于起始针数' };
    if (end < 0) return { ok: false, msg: '目标针数不能为负' };
    const dec = start - end;
    const st = STITCH_MAP[stitchType] || STITCH_MAP.X;
    const opName = st.name + '减针';
    const nBase = start - 2 * dec;             // 平针数（每个减针消耗 2 针）
    if (nBase < 0) {
      const sch = { sym: `（${st.dec}）×${dec} 次（密集）`, text: `本圈由 ${start} 减至 ${end}，需 ${dec} 次${opName}，减针超过半数，建议在相邻针目连续并针收拢。`, legend: `${st.dec}＝${opName}` };
      return { ok: true, type: '均匀减针', dec, start, end, stitch: st, stitchName: st.name,
        compact: `（${st.dec}）×${dec} 次（本圈减针较多，建议连续并针收拢）`,
        steps: [`本圈由 ${start} 减至 ${end}，需 ${dec} 次${opName}`, `减针超过半数，建议在相邻针目连续并针（${st.dec} 连用）`],
        summary: `${start} 针均匀减至 ${end} 针`, patternSym: sch.sym, patternText: sch.text, legend: sch.legend };
    }
    const g = Math.floor(nBase / dec);
    const r = nBase % dec;
    const sch = buildScheme(g, r, dec, st.base, st.dec, opName, st.name, start, end, '减');
    const compact = `（${st.base}×${g}${st.dec}）×${dec} 次` + (r ? `，（${st.base}×${g + 1}${st.dec}）×${r} 次` : '');
    const steps = [
      `本圈共减 ${dec} 针，由 ${start} → ${end}`,
      `每 ${g} 个${st.name}后做 1 次${opName}` + (r ? `，其中 ${r} 处间隔为 ${g + 1} 个` : '')
    ];
    return { ok: true, type: '均匀减针', dec, start, end, stitch: st, stitchName: st.name,
      compact, steps, summary: `${start} 针均匀减至 ${end} 针`,
      patternSym: sch.sym, patternText: sch.text, legend: sch.legend };
  }

  // 环形总针数校验：给定“每组针数”和“重复次数”
  function roundValidate(perGroup, repeats) {
    perGroup = Math.round(+perGroup); repeats = Math.round(+repeats);
    if (!perGroup || !repeats || perGroup <= 0 || repeats <= 0) return { ok: false, msg: '请输入每组针数与重复次数' };
    const total = perGroup * repeats;
    return {
      ok: true, type: '环形总针数校验', total, perGroup, repeats,
      compact: `( 每组 ${perGroup} 针 ) × ${repeats} 组 = ${total} 针`,
      steps: [`每组 ${perGroup} 针，重复 ${repeats} 组`, `本圈总针数为 ${total} 针；若与上一圈衔接，请确认加/减针后总数一致。`],
      summary: `校验通过：总针数 ${total}`
    };
  }

  // 收口方案：把 holes 个镂空/锁针长针组合均匀分配到 total 针上
  // mode: 'ch' 锁针镂空收口；'dc' 锁针长针组合收口
  function closing(total, holes, mode) {
    total = Math.round(+total); holes = Math.round(+holes);
    if (!total || !holes || total <= 0 || holes <= 0) return { ok: false, msg: '请输入总针数与收口孔数' };
    if (holes > total) return { ok: false, msg: '收口孔数不能超过总针数' };
    const step = Math.max(1, Math.round(total / holes));
    const positions = [];
    for (let i = 1; i <= holes; i++) positions.push(Math.round(i * (total / holes)));
    const unit = mode === 'dc' ? '（2锁针，1长针，空1针引拔）' : '（1锁针，引拔形成镂空）';
    const compact = `( 每 ${step} 针做 1 个收口单元 ) ×${holes} 次`;
    const steps = [
      `在每 ${step} 针处均匀安排 1 个收口单元 ${unit}`,
      `共 ${holes} 个孔，落在第 ${positions.join('、')} 针`,
      `收口单元说明：锁针形成镂空，引拔连接；组合长针可做出花瓣状收口`
    ];
    return { ok: true, type: mode === 'dc' ? '锁针长针组合收口' : '镂空收口', total, holes, step, unit, compact, steps, summary: `均匀分配 ${holes} 个收口孔，间隔约 ${step} 针` };
  }

  return { evenIncrease, evenDecrease, roundValidate, closing };
})();
