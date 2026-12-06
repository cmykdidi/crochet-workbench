/* ===== 数据层：IndexedDB 封装 + 种子数据 ===== */
const DB = (function () {
  const DB_NAME = 'crochet_workbench';
  const DB_VERSION = 3; // v3：新增 pixels（像素图解），老数据原样保留
  const STORES = ['projects', 'stitches', 'diagrams', 'pixels', 'yarns', 'tools', 'calcDrafts', 'settings', 'drafts'];
  let _db = null;

  function open() {
    return new Promise((resolve, reject) => {
      if (_db) return resolve(_db);
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        STORES.forEach((s) => {
          if (!db.objectStoreNames.contains(s)) {
            const os = db.createObjectStore(s, { keyPath: 'id' });
            os.createIndex('updatedAt', 'updatedAt', { unique: false });
          }
        });
      };
      req.onsuccess = (e) => { _db = e.target.result; resolve(_db); };
      req.onerror = (e) => reject(e.target.error);
    });
  }

  function tx(store, mode) {
    return open().then((db) => db.transaction(store, mode).objectStore(store));
  }

  function put(store, val) {
    return tx(store, 'readwrite').then((os) => new Promise((res, rej) => {
      const r = os.put(val);
      r.onsuccess = () => res(val);
      r.onerror = () => rej(r.error);
    }));
  }

  function getAll(store) {
    return tx(store, 'readonly').then((os) => new Promise((res, rej) => {
      const r = os.getAll();
      r.onsuccess = () => res(r.result || []);
      r.onerror = () => rej(r.error);
    }));
  }

  function get(store, id) {
    return tx(store, 'readonly').then((os) => new Promise((res, rej) => {
      const r = os.get(id);
      r.onsuccess = () => res(r.result || null);
      r.onerror = () => rej(r.error);
    }));
  }

  function del(store, id) {
    return tx(store, 'readwrite').then((os) => new Promise((res, rej) => {
      const r = os.delete(id);
      r.onsuccess = () => res(true);
      r.onerror = () => rej(r.error);
    }));
  }

  function clear(store) {
    return tx(store, 'readwrite').then((os) => new Promise((res, rej) => {
      const r = os.clear();
      r.onsuccess = () => res(true);
      r.onerror = () => rej(r.error);
    }));
  }

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  /* ---- 种子针法库（中式 X 系符号） ---- */
  const SEED_STITCHES = [
    { symbol: 'CH', name: '辫子针/锁针', instruction: '绕线在钩针上拉出一个链状小环，是最基础的起针与衔接针。', tip: '起立针常用；数针时一个锁针的“小V”算1针。' },
    { symbol: 'X', name: '短针', instruction: '插入针目，绕线拉出（此时2线圈），再绕线一次穿过2线圈。', tip: '高度最低、织物最密实，最基础常用针。' },
    { symbol: 'V', name: '短针加针', instruction: '在同一个针目里连续钩2个短针，使该处针数+1。', tip: '圈钩加针基础，看清“一个洞洞2针”。' },
    { symbol: 'A', name: '短针减针', instruction: '将连续2个短针并成1针：挑起下一针目拉出，再挑下一针目拉出，最后一起引拔收拢。', tip: '标准减针，正面较隐形。' },
    { symbol: 'W', name: '短针三加针', instruction: '在同一个针目里连续钩3个短针，使该处针数+2。', tip: '常用在脚掌、花瓣等加针处。' },
    { symbol: 'M', name: '短针三减针', instruction: '将连续3个短针并成1针。', tip: '快速减针，注意别拉太紧导致变形。' },
    { symbol: 'T', name: '中长针', instruction: '先绕线，插入针目拉出（3线圈），再绕线一次穿过全部3线圈。', tip: '高度介于短针与长针之间。' },
    { symbol: 'TV', name: '中长针加针', instruction: '同一针目钩2个中长针，针数+1。', tip: '中长针加针。' },
    { symbol: 'TA', name: '中长针减针', instruction: '相邻2个中长针并1针。', tip: '中长针减针。' },
    { symbol: 'TW', name: '中长针三加针', instruction: '同一针目钩3个中长针，针数+2。', tip: '中长针三加针。' },
    { symbol: 'TM', name: '中长针三减针', instruction: '相邻3个中长针并1针。', tip: '中长针三减针。' },
    { symbol: 'SL', name: '引拔针', instruction: '插入针目，绕线直接拉过钩针上所有线圈，不增加高度。', tip: '用于连接圈、收边、换色衔接。' },
    { symbol: 'K', name: '空针', instruction: '跳过指定数量的针目不钩，形成空隙或留待后续连接。', tip: '常与锁针搭配做出镂空。' },
    { symbol: 'F', name: '长针', instruction: '绕线，插入针目拉出，绕线穿过前2线圈，再绕线穿过剩余2线圈。', tip: '最常用花样针，起立3锁针算1长针。' },
    { symbol: 'FV', name: '长针加针', instruction: '同一针目钩2个长针，针数+1。', tip: '长针加针。' },
    { symbol: 'FA', name: '长针减针', instruction: '相邻2个长针并1针。', tip: '长针减针（对应美规 DC2TOG）。' },
    { symbol: 'FW', name: '长针三加针', instruction: '同一针目钩3个长针，针数+2。', tip: '长针三加针。' },
    { symbol: 'FM', name: '长针三减针', instruction: '相邻3个长针并1针。', tip: '长针三减针。' },
    { symbol: 'E', name: '长长针', instruction: '绕线2次，插入针目拉出，分三次每次绕线穿过2线圈。', tip: '高度很高，常用于镂空与蕾丝。' },
    { symbol: 'EV', name: '长长针加针', instruction: '同一针目钩2个长长针，针数+1。', tip: '长长针加针。' },
    { symbol: 'EA', name: '长长针减针', instruction: '相邻2个长长针并1针。', tip: '长长针减针。' },
    { symbol: 'EW', name: '长长针三加针', instruction: '同一针目钩3个长长针，针数+2。', tip: '长长针三加针。' },
    { symbol: 'EM', name: '长长针三减针', instruction: '相邻3个长长针并1针。', tip: '长长针三减针。' },
    { symbol: 'BLO', name: '内半针（远离自己）', instruction: '只挑辫子针靠里、远离自己的一面那股线入针钩织。', tip: '做出明显“梗”纹理，常用于鞋底、衣物边。' },
    { symbol: 'FLO', name: '外半针（靠近自己）', instruction: '只挑辫子针靠外、靠近自己的一面那股线入针钩织。', tip: '常配合 BLO 做出立体装饰边。' },
    { symbol: 'G', name: '爆米花针', instruction: '起立3个辫子针，在同一针目里钩5个长针，取下钩针，从第一个长针的针目入针拉过线圈，再钩1个锁针固定。', tip: '形成凸起的“爆米花”立体颗粒，注意最后锁针固定。' },
    { symbol: 'Q', name: '枣形针', instruction: '在同一针目里钩3个未完成的中长针（每针只完成一半、留线圈在针上），最后一次性绕线引过所有线圈。', tip: '比爆米花针更扁平的立体针，常用在花朵中心。' },
    { symbol: 'N', name: '扭转短针/反短针', instruction: '从当前针目反着勾短针（钩针从后向前绕，把线扭一下再拉出），形成一条紧密的绳状边。', tip: '常用于收边，做出圆润不卷的边。' },
    { symbol: 'NX', name: '内钩短针', instruction: '钩针先向前穿过下一个针目的“梗”下方，再从该针目穿出，按短针方式钩织。', tip: '在织物表面形成凸起的纵向纹理。' },
    { symbol: 'NT', name: '内钩中长针', instruction: '钩针在“梗”下面一根线穿过、从下一针目穿出，按中长针方式钩织。', tip: '形成内钩立体纹理。' },
    { symbol: 'NF', name: '内钩长针', instruction: '同内钩思路，按长针方式在针目梗下穿过钩织。', tip: '立体绞花、麻花效果常用。' },
    { symbol: 'WX', name: '外钩短针', instruction: '钩针从针目外侧（靠近自己一面）绕过梗，从下一针目背后穿出，按短针方式钩织。', tip: '与内钩相对，形成外凸纹理。' },
    { symbol: 'WT', name: '外钩中长针', instruction: '钩针从针目外侧绕过梗，按中长针方式钩织。', tip: '外凸立体纹理。' }
  ];

  // 美规旧符号（本版不再使用），迁移时清除以免与中式符号并存混淆
  const DEPRECATED_SYMBOLS = ['SC', 'HDC', 'DC', 'TR', 'INC', 'DEC', 'SC2TOG', 'DC2TOG', 'RND', 'ROW', 'RS', 'WS'];
  const STITCH_SEED_VERSION = 2;

  async function ensureStitchLibrary() {
    const list = await getAll('stitches');
    if (list.length === 0) {
      const now = Date.now();
      for (const s of SEED_STITCHES) {
        await put('stitches', { id: uid('st'), symbol: s.symbol, name: s.name, instruction: s.instruction, tip: s.tip, seed: true, createdAt: now, updatedAt: now });
      }
      await put('settings', { id: 'stitchSeedVersion', value: STITCH_SEED_VERSION });
      return;
    }
    const cfg = await get('settings', 'stitchSeedVersion');
    if (cfg && cfg.value === STITCH_SEED_VERSION) return; // 已是最新版，保留用户可能的编辑
    const newSyms = new Set(SEED_STITCHES.map(s => s.symbol));
    const existingBySym = new Map(list.map(s => [s.symbol, s]));
    const now = Date.now();
    for (const s of SEED_STITCHES) {
      const ex = existingBySym.get(s.symbol);
      if (ex) {
        await put('stitches', { ...ex, name: s.name, instruction: s.instruction, tip: s.tip, seed: true, updatedAt: now });
      } else {
        await put('stitches', { id: uid('st'), symbol: s.symbol, name: s.name, instruction: s.instruction, tip: s.tip, seed: true, createdAt: now, updatedAt: now });
      }
    }
    for (const ex of list) {
      if (DEPRECATED_SYMBOLS.includes(ex.symbol) && !newSyms.has(ex.symbol)) await del('stitches', ex.id);
    }
    await put('settings', { id: 'stitchSeedVersion', value: STITCH_SEED_VERSION });
  }

  return { open, put, getAll, get, del, clear, uid, ensureStitchLibrary, STORES };
})();
