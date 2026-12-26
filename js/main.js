/**
 * main.js — 启动 + hash 路由
 * 路由表:#/hangar(默认) #/aircraft/<variantId> #/airports #/wiki #/game
 *         #/login #/register #/account(本机账号) #/terms #/privacy #/cookies(法律文档) #/links(友情链接)
 *         #/compare(机型对比) #/cabin(舱内漫游)
 *         P16:#/footprint(飞行足迹) #/range(航程圈) #/timeline(客机时间线) #/engines(发动机图鉴)
 *             #/airlines(航司图鉴) #/spotter(辨机指南) #/guess(看图猜机) —— 归"更多"菜单高亮
 * 页面模块约定:导出 render(container, params) → 返回清理函数或 null。
 * 切换路由时先调用上一页的清理函数(释放 3D 场景 RAF/监听器),再挂载新页。
 */

import { getSession } from './core/auth.js';
import { initConsentBanner } from './core/consent.js';
import { initSearchPalette } from './ui/search.js';
import { initI18n, applyDOM, contentNotice } from './core/i18n.js';

const app = document.getElementById('app');

/** 路由表:懒加载各页面模块 */
const ROUTES = {
  hangar:   { module: () => import('./ui/hangar.js'),   nav: 'hangar' },
  aircraft: { module: () => import('./ui/viewer.js'),    nav: 'hangar' },
  cabin:    { module: () => import('./ui/cabin.js'),     nav: 'hangar' },  // P4 舱内漫游
  airports: { module: () => import('./ui/airports.js'),  nav: 'airports' },
  wiki:     { module: () => import('./ui/wiki.js'),      nav: 'wiki' },
  game:     { module: () => import('./ui/game.js'),      nav: 'game' },
  compare:  { module: () => import('./ui/compare.js'),   nav: 'hangar' },  // 机型对比,归"机库"高亮
  login:    { module: () => import('./ui/auth.js'),      nav: '' },
  register: { module: () => import('./ui/auth.js'),      nav: '' },
  account:  { module: () => import('./ui/account.js'),   nav: '' },
  terms:    { module: () => import('./ui/legal.js'),     nav: '' },
  privacy:  { module: () => import('./ui/legal.js'),     nav: '' },
  cookies:  { module: () => import('./ui/legal.js'),     nav: '' },
  links:    { module: () => import('./ui/links.js'),     nav: '' },  // 友情链接
  /* P16 新增页面:统一归"更多"菜单,导航高亮到菜单按钮 */
  timeline: { module: () => import('./ui/timeline.js'),  nav: 'more' },  // 客机进化时间线
  engines:  { module: () => import('./ui/engines.js'),   nav: 'more' },  // 发动机图鉴
  airlines: { module: () => import('./ui/airlines.js'),  nav: 'more' },  // 航司图鉴
  footprint:{ module: () => import('./ui/footprint.js'), nav: 'more' },  // 飞行足迹
  range:    { module: () => import('./ui/range.js'),     nav: 'more' },  // 航程圈
  spotter:  { module: () => import('./ui/spotter.js'),   nav: 'more' },  // 辨机指南(易混机型 3D 并排比对)
  guess:    { module: () => import('./ui/guess.js'),     nav: 'more' },  // 看图猜机(飞友实拍照片四选一)
};

let currentCleanup = null; // 当前页面的清理函数
let navToken = 0;          // 防止快速切换路由时旧异步导入覆盖新页面

/** 解析 location.hash → 路径段数组;非法或为空时落到 hangar */
function parseHash() {
  const raw = location.hash.replace(/^#/, '');
  if (!raw.startsWith('/')) return ['hangar'];
  const segments = raw.split('/').filter(Boolean);
  return segments.length ? segments : ['hangar'];
}

/** 根据路由名高亮顶部导航(aircraft 归属"机库"高亮;P16 页面归属"更多"菜单按钮) */
function setActiveNav(navName) {
  document.querySelectorAll('.site-header [data-route]').forEach((a) => {
    a.classList.toggle('active', a.dataset.route === navName);
  });
}

async function navigate() {
  const token = ++navToken;
  const segments = parseHash();
  const route = ROUTES[segments[0]] ? segments[0] : 'hangar';

  let mod;
  try {
    mod = await ROUTES[route].module();
  } catch (err) {
    console.error('[router] 页面模块加载失败:', route, err);
    return;
  }
  if (token !== navToken) return; // 已有更新的导航,丢弃本次结果

  if (typeof currentCleanup === 'function') {
    try { currentCleanup(); } catch (err) { console.warn('[router] 清理上一页失败:', err); }
  }
  currentCleanup = null;

  app.innerHTML = '';
  window.scrollTo(0, 0);

  const cleanup = mod.render(app, { segments, route });
  currentCleanup = typeof cleanup === 'function' ? cleanup : null;
  setActiveNav(ROUTES[route].nav);

  /* P10 多语言:内容型页面在专用槽位挂"深度内容暂仅中文"提示(不进 #app,
     避免被各页异步数据加载的整体重写冲掉)+ 渲染树文本翻译 */
  const note = contentNotice();
  const noteSlot = document.getElementById('i18n-note-slot');
  if (noteSlot) {
    noteSlot.innerHTML = (note && ['wiki', 'game', 'airports', 'aircraft', 'terms', 'privacy', 'cookies',
      'timeline', 'engines', 'airlines', 'footprint', 'range', 'spotter', 'guess'].includes(route)) ? note : '';
  }
  applyDOM(app);
}

window.addEventListener('hashchange', navigate);

/* 语言切换:语言包已在 i18n 内部就绪,重渲染当前路由即可 */
window.addEventListener('cav3d:langchange', () => navigate());

/* ---------- "更多"菜单(P16):事件委托挂在 document 上,语言切换重绘 header 后依然生效 ---------- */
/* 收起菜单并同步 aria-expanded;点按钮本身时保留它自己的开合状态 */
function closeMoreMenus(keep) {
  document.querySelectorAll('.nav-more.open').forEach((box) => {
    if (box === keep) return;
    box.classList.remove('open');
    const own = box.querySelector('.nav-more-btn');
    if (own) own.setAttribute('aria-expanded', 'false');
  });
}
document.addEventListener('click', (e) => {
  const btn = e.target.closest && e.target.closest('.nav-more-btn');
  if (btn) {
    const box = btn.closest('.nav-more');
    if (box) box.classList.toggle('open');
    btn.setAttribute('aria-expanded', String(!!box && box.classList.contains('open')));
    closeMoreMenus(box);
    return;
  }
  /* 其余任何点击(含选中菜单项)都收起:触屏没有 hover,不收起会一直盖住页面 */
  closeMoreMenus();
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  closeMoreMenus();
});

/* ---------- header 账号徽标(登录入口 / 已登录头像) ---------- */

const headerAuth = document.getElementById('header-auth');

function renderHeaderAuth() {
  const session = getSession();
  if (!session) {
    headerAuth.innerHTML = '<a class="btn btn-ghost btn-sm header-auth-btn" href="#/login">登录 / 注册</a>';
    return;
  }
  headerAuth.innerHTML = `
    <a class="user-chip" href="#/account" title="个人中心">
      <span class="user-avatar" aria-hidden="true">${session.username.slice(0, 1)}</span>
      <span class="user-name">${session.username}</span>
    </a>`;
}

window.addEventListener('cav3d:authchange', renderHeaderAuth);

// 初始进入:无 hash 时静默替换为 #/hangar(不触发 hashchange,需手动渲染一次)
if (!location.hash) history.replaceState(null, '', '#/hangar');
renderHeaderAuth();
initConsentBanner();
initSearchPalette();
/* P10:先就绪语言包(含首访语言检测),再做首屏渲染与 header/footer 翻译 */
initI18n().then(() => navigate());

/* P12 PWA:注册 Service Worker(仅 https/localhost 生效;相对模块路径解析,
   GitHub Pages 子路径与本地服务器均正确落到站点根的 sw.js) */
if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
  navigator.serviceWorker.register(new URL('../sw.js', import.meta.url).href)
    .catch((err) => console.warn('[pwa] Service Worker 注册失败:', err));
}
