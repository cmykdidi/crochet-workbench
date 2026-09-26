/* ===== 钩织计算器算法 ===== */
const Calc = (function () {
  const plural = (n, w) => `${n}${w}`;

  // 均匀加针：将起始 S 个针目，每个展开为 k 针（k=m 或 m+1），总和 = E
  function evenIncrease(start, end) {
    start = Math.round(+start); end = Math.round(+end);
    if (!start || !end || start <= 0 || end <= 0) return { ok: false, msg: '请输入大于 0 的针数' };
    if (end <= start) return { ok: false, msg: '目标针数需大于起始针数' };
    const inc = end - start;
    const m = Math.floor(end / start);     // 每个针目基础展开针数
    const extra = end % start;            // 多展开 1 针的针目数
    const same = start - extra;
    let compact;
    if (extra === 0) compact = `（${m}针同针目）×${start} 次`;
    else compact = `（${m}针同针目）×${same} 次，（${m + 1}针同针目）×${extra} 次`;
    const steps = [
      `将起始的 ${start} 个针目，每个展开为 ${m} 或 ${m + 1} 针（同针目内连续钩）`,
      `其中 ${extra} 个针目展开为 ${m + 1} 针，其余 ${same} 个展开为 ${m} 针`,
      `合计 ${start} 针目 → ${end} 针（均匀加 ${inc} 针）`
    ];
    return { ok: true, type: '均匀加针', inc, start, end, compact, steps, summary: `${start} 针目均匀加至 ${end} 针` };
  }

  // 均匀减针：D=S-E 次减针，均匀分布在 S 针中
  function evenDecrease(start, end) {
    start = Math.round(+start); end = Math.round(+end);
    if (!start || !end || start <= 0 || end <= 0) return { ok: false, msg: '请输入大于 0 的针数' };
    if (end >= start) return { ok: false, msg: '目标针数需小于起始针数' };
    if (end < 0) return { ok: false, msg: '目标针数不能为负' };
    const dec = start - end;
    const P = 2 * end - start;  // 减针之间保留的短针总数
    if (P < 0) {
      return {
        ok: true, type: '均匀减针', dec, start, end, compact: `（减针）×${dec} 次（本圈减针较多，建议连续并针收拢）`,
        steps: [`本圈由 ${start} 减至 ${end}，需 ${dec} 次减针`, `减针超过半数，建议在相邻针目连续并针（如 dc2tog / sc2tog 连用）`],
        summary: `${start} 针均匀减至 ${end} 针`
      };
    }
    const q = Math.floor(P / dec);   // 每组减针前的短针数
    const r = P % dec;
    const compact = q > 0 ? `（${q}针,减针）×${dec} 次` + (r > 0 ? `，余 ${r}针` : '') : `（减针）×${dec} 次`;
    const steps = [
      `本圈共减 ${dec} 针，由 ${start} → ${end}`,
      `每 ${q} 针短针后做 1 次减针，重复 ${dec} 次` + (r > 0 ? `，最后余 ${r} 针` : '')
    ];
    return { ok: true, type: '均匀减针', dec, start, end, compact, steps, summary: `${start} 针均匀减至 ${end} 针` };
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
