const view = document.querySelector('#view');
const loginDialog = document.querySelector('#login-dialog');
const toast = document.querySelector('#toast');
const nav = document.querySelector('#main-nav');
const menuButton = document.querySelector('.menu-button');
const editorMode = new URLSearchParams(location.search).get('edit') === '1';
const contentStorageKey = 'course-demo-content-v1';
const imageStorageKey = 'course-demo-images-v1';
const resultLayoutMigrationKey = 'course-demo-result-layout-v2';

let signedIn = sessionStorage.getItem('course-demo-session') === 'active';
let bookings = JSON.parse(localStorage.getItem('course-demo-bookings') || '[]');
let contentOverrides = JSON.parse(localStorage.getItem(contentStorageKey) || '{}');
let imageOverrides = JSON.parse(localStorage.getItem(imageStorageKey) || '[]');
let recoveredCopyCount = 0;
let selectedImageAnchorKey = '';

async function loadPublishedContent() {
  try {
    const response = await fetch('course-demo-content.json', { cache: 'no-store' });
    if (!response.ok) return;
    const payload = await response.json();
    if (!['course-demo-content-v1', 'course-demo-content-v2'].includes(payload.format) || !payload.content || typeof payload.content !== 'object') return;

    const localContent = contentOverrides;
    const localImages = imageOverrides;
    contentOverrides = { ...payload.content, ...localContent };

    if (payload.format === 'course-demo-content-v2' && Array.isArray(payload.images)) {
      const publishedImages = payload.images.filter(item =>
        item && typeof item.id === 'string' && typeof item.page === 'string' && typeof item.dataUrl === 'string' && item.dataUrl.startsWith('data:image/')
      );
      const localImageIds = new Set(localImages.map(item => item.id));
      imageOverrides = [...publishedImages.filter(item => !localImageIds.has(item.id)), ...localImages];
    }
  } catch {
    // Keep the built-in demo content when the published content file is unavailable.
  }
}

const initialEditorPage = location.hash.replace('#/', '');
if (editorMode && (initialEditorPage === 'account' || initialEditorPage === 'results')) {
  signedIn = true;
  sessionStorage.setItem('course-demo-session', 'active');
}

const exams = [
  { id: 'EX-2701', type: '学术类', mode: '机考', city: '上海', date: '2027-01-16', time: '上午场', center: '示例城市语言考试中心 A', fee: '¥2,170', seats: 12 },
  { id: 'EX-2702', type: '培训类', mode: '机考', city: '北京', date: '2027-01-23', time: '下午场', center: '示例城市语言考试中心 B', fee: '¥2,170', seats: 7 },
  { id: 'EX-2703', type: '学术类', mode: '纸笔', city: '广州', date: '2027-02-06', time: '上午场', center: '示例城市大学考试中心', fee: '¥2,170', seats: 18 },
  { id: 'EX-2704', type: '签证类', mode: '机考', city: '成都', date: '2027-02-20', time: '上午场', center: '示例城市国际教育中心', fee: '¥2,220', seats: 4 },
  { id: 'EX-2705', type: '学术类', mode: '机考', city: '深圳', date: '2027-03-13', time: '下午场', center: '示例城市语言考试中心 C', fee: '¥2,170', seats: 22 }
];

const scores = [
  { date: '2027年1月16日', mode: '机考', center: '示例城市语言考试中心 A', number: 'DEMO-516347', values: ['7.0', '7.5', '6.5', '7.0', '7.0'], certificate: 'DEMO27A516347' },
  { date: '2026年11月14日', mode: '机考', center: '示例城市语言考试中心 B', number: 'DEMO-512355', values: ['6.5', '7.0', '6.5', '6.5', '6.5'], certificate: 'DEMO26B512355' }
];

function saveBookings() {
  localStorage.setItem('course-demo-bookings', JSON.stringify(bookings));
}

function notify(message) {
  toast.textContent = message;
  toast.classList.add('show');
  window.clearTimeout(notify.timer);
  notify.timer = window.setTimeout(() => toast.classList.remove('show'), 2600);
}

function hashText(text) {
  let hash = 5381;
  for (const character of text) hash = ((hash << 5) + hash) ^ character.charCodeAt(0);
  return (hash >>> 0).toString(36);
}

function elementPath(root, element) {
  const parts = [];
  let current = element;
  while (current && current !== root) {
    const siblings = Array.from(current.parentElement?.children || []);
    parts.unshift(`${current.tagName.toLowerCase()}:${siblings.indexOf(current)}`);
    current = current.parentElement;
  }
  return parts.join('/');
}

function copyCandidates(root) {
  const selector = 'h1,h2,h3,h4,p,li,summary,button,label,small,strong,b,em,dt,dd,span,.score-table div,.result-card-title,.footer-bottom';
  return Array.from(root.querySelectorAll(selector)).filter(element => {
    if (Array.from(element.children).some(child => child.tagName !== 'BR')) return false;
    if (!element.textContent.trim()) return false;
    return !element.matches('.process-icon,.process-arrow,.avatar,.brand-mark,.dialog-close');
  });
}

function getEditableText(element) {
  return (element.innerText || element.textContent).trim();
}

function setEditableText(element, text) {
  if (!text.includes('\n') && !element.querySelector('br')) {
    element.textContent = text;
    return;
  }
  const lines = text.split('\n');
  element.replaceChildren();
  lines.forEach((line, index) => {
    if (index) element.append(document.createElement('br'));
    element.append(document.createTextNode(line));
  });
}

function findLegacyOverride(scope, currentPath, original, element) {
  const candidateKeys = [];
  const originalHash = hashText(original);
  const addPathMatch = path => {
    if (!path) return;
    const prefix = `${scope}:${path}:`;
    const match = Object.keys(contentOverrides).find(key => key.startsWith(prefix));
    if (match) candidateKeys.push(match);
  };

  addPathMatch(element.dataset.legacyCopyPath);

  if (scope === 'page:results') {
    let legacyPath = currentPath;
    if (currentPath.includes('/section:1/article:1/')) {
      legacyPath = currentPath.replace('/section:1/article:1/', '/section:1/article:2/');
    } else if (currentPath.includes('/section:1/article:2/')) {
      legacyPath = currentPath.replace('/section:1/article:2/', '/section:1/article:3/');
    }
    if (legacyPath !== currentPath) {
      const legacyKey = `${scope}:${legacyPath}:${originalHash}`;
      if (Object.hasOwn(contentOverrides, legacyKey)) candidateKeys.push(legacyKey);
    }
  }

  if (!candidateKeys.length) {
    const suffix = `:${originalHash}`;
    const sameTextKeys = Object.keys(contentOverrides).filter(key => key.startsWith(`${scope}:`) && key.endsWith(suffix));
    if (sameTextKeys.length === 1) candidateKeys.push(sameTextKeys[0]);
  }

  return candidateKeys.length ? contentOverrides[candidateKeys[0]] : undefined;
}

function migrateLegacyResultLayout() {
  if (localStorage.getItem(resultLayoutMigrationKey) === 'done') return 0;

  const oldFirstPrefix = 'page:results:div:0/section:1/article:2/';
  const oldSecondPrefix = 'page:results:div:0/section:1/article:3/';
  const newFirstPrefix = 'page:results:div:0/section:1/article:1/';
  const newSecondPrefix = 'page:results:div:0/section:1/article:2/';
  const snapshot = Object.entries(contentOverrides);
  const migrated = {};

  snapshot.forEach(([key, value]) => {
    if (key.startsWith(oldFirstPrefix)) {
      const newKey = key.replace(oldFirstPrefix, newFirstPrefix);
      if (!Object.hasOwn(contentOverrides, newKey)) migrated[newKey] = value;
    }
  });

  snapshot.forEach(([key, value]) => {
    if (key.startsWith(oldSecondPrefix)) {
      migrated[key.replace(oldSecondPrefix, newSecondPrefix)] = value;
    }
  });

  Object.assign(contentOverrides, migrated);
  localStorage.setItem(resultLayoutMigrationKey, 'done');
  if (Object.keys(migrated).length) localStorage.setItem(contentStorageKey, JSON.stringify(contentOverrides));
  return Object.keys(migrated).length;
}

function saveImages(message = '') {
  try {
    localStorage.setItem(imageStorageKey, JSON.stringify(imageOverrides));
    const status = document.querySelector('#copy-editor-status');
    if (status) status.textContent = '图片已保存';
    if (message) notify(message);
    return true;
  } catch {
    notify('图片保存空间不足，请删除部分图片或改用较小的图片');
    return false;
  }
}

function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('not-image'));
      return;
    }
    const source = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const maxSide = 1600;
      const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
      const width = Math.max(1, Math.round(image.naturalWidth * scale));
      const height = Math.max(1, Math.round(image.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0, width, height);
      URL.revokeObjectURL(source);
      const dataUrl = canvas.toDataURL('image/webp', 0.82);
      resolve({ dataUrl, width, height });
    };
    image.onerror = () => {
      URL.revokeObjectURL(source);
      reject(new Error('image-load'));
    };
    image.src = source;
  });
}

function imageId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `image-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function addImageFiles(files) {
  const page = currentPage();
  let added = 0;
  for (const file of Array.from(files)) {
    try {
      const stored = await loadImageFile(file);
      const item = {
        id: imageId(),
        page,
        anchorKey: selectedImageAnchorKey,
        dataUrl: stored.dataUrl,
        alt: file.name.replace(/\.[^.]+$/, '') || '用户添加的图片',
        caption: '',
        size: 'medium',
        createdAt: Date.now()
      };
      imageOverrides.push(item);
      if (!saveImages()) {
        imageOverrides.pop();
        break;
      }
      added += 1;
    } catch {
      notify(`无法读取图片：${file.name}`);
    }
  }
  if (added) {
    render(page);
    notify(`已添加并保存 ${added} 张图片`);
  }
}

function createSavedImage(item) {
  const figure = document.createElement('figure');
  figure.className = `saved-editor-image image-size-${item.size || 'medium'}`;
  figure.dataset.imageId = item.id;

  const image = document.createElement('img');
  image.src = item.dataUrl;
  image.alt = item.alt || '用户添加的图片';
  figure.append(image);

  if (item.caption || editorMode) {
    const caption = document.createElement('figcaption');
    caption.textContent = item.caption || '';
    if (editorMode) {
      caption.contentEditable = 'true';
      caption.spellcheck = false;
      caption.dataset.imageCaption = item.id;
      caption.dataset.placeholder = '点击这里添加图片说明';
      caption.setAttribute('aria-label', '编辑图片说明');
    }
    figure.append(caption);
  }

  if (editorMode) {
    const controls = document.createElement('div');
    controls.className = 'saved-image-controls';
    [['smaller', '缩小'], ['larger', '放大'], ['delete', '删除']].forEach(([action, label]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.imageAction = action;
      button.dataset.imageId = item.id;
      button.textContent = label;
      controls.append(button);
    });
    figure.append(controls);
  }
  return figure;
}

function imagePlacementTarget(anchor) {
  return anchor.closest('.result-row,.notice-row,.info-card,.account-exam-card,.service-card,.process-panel,.panel,.candidate-grid>div,p,li,h1,h2,h3,h4,summary') || anchor;
}

function renderSavedImages(page) {
  const pageImages = imageOverrides.filter(item => item.page === page && typeof item.dataUrl === 'string' && item.dataUrl.startsWith('data:image/'));
  if (!pageImages.length) return;

  let fallback = null;
  const lastPlaced = new Map();
  pageImages.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).forEach(item => {
    const figure = createSavedImage(item);
    const anchor = item.anchorKey
      ? Array.from(view.querySelectorAll('[data-copy-key]')).find(element => element.dataset.copyKey === item.anchorKey)
      : null;
    const placementTarget = anchor ? imagePlacementTarget(anchor) : null;
    const previous = lastPlaced.get(item.anchorKey) || placementTarget;
    if (previous?.parentElement && view.contains(previous)) {
      previous.insertAdjacentElement('afterend', figure);
      lastPlaced.set(item.anchorKey, figure);
      return;
    }
    if (!fallback) {
      fallback = document.createElement('section');
      fallback.className = 'saved-image-gallery shell';
      fallback.setAttribute('aria-label', '用户添加的图片');
      view.append(fallback);
    }
    fallback.append(figure);
  });
}

function updateImage(itemId, action) {
  const index = imageOverrides.findIndex(item => item.id === itemId);
  if (index < 0) return;
  if (action === 'delete') {
    if (!confirm('删除这张图片？此操作会同时删除浏览器中保存的图片。')) return;
    imageOverrides.splice(index, 1);
    saveImages('图片已删除');
    render(currentPage());
    return;
  }
  const sizes = ['small', 'medium', 'large', 'full'];
  const current = Math.max(0, sizes.indexOf(imageOverrides[index].size));
  const next = action === 'larger' ? Math.min(sizes.length - 1, current + 1) : Math.max(0, current - 1);
  imageOverrides[index].size = sizes[next];
  saveImages();
  render(currentPage());
}

function bindCopyRoot(root, scope) {
  if (!root) return;
  copyCandidates(root).forEach(element => {
    const original = getEditableText(element);
    const path = elementPath(root, element);
    const key = `${scope}:${path}:${hashText(original)}`;
    element.dataset.copyKey = key;
    if (Object.hasOwn(contentOverrides, key)) {
      setEditableText(element, contentOverrides[key]);
    } else {
      const legacyValue = findLegacyOverride(scope, path, original, element);
      if (legacyValue !== undefined) {
        contentOverrides[key] = legacyValue;
        setEditableText(element, legacyValue);
        recoveredCopyCount += 1;
      }
    }
    if (!editorMode) return;
    element.contentEditable = 'true';
    element.spellcheck = false;
    element.setAttribute('role', 'textbox');
    element.setAttribute('aria-label', `编辑文字：${original.slice(0, 24)}`);
  });
}

function saveContent(message = '文字修改已保存到当前浏览器') {
  localStorage.setItem(contentStorageKey, JSON.stringify(contentOverrides));
  const status = document.querySelector('#copy-editor-status');
  if (status) status.textContent = '已保存';
  notify(message);
}

function createEditorToolbar() {
  if (!editorMode || document.querySelector('#copy-editor')) return;
  document.body.classList.add('editor-mode');
  const toolbar = document.createElement('aside');
  toolbar.id = 'copy-editor';
  toolbar.className = 'copy-editor';
  toolbar.innerHTML = `<div class="copy-editor-copy"><strong>文字与图片编辑模式</strong><span>点击文字选择插图位置，再添加图片 · 内容仅保存到本浏览器</span></div>
    <label class="copy-editor-page">切换页面
      <select id="copy-editor-page" aria-label="切换要编辑的页面">
        <option value="home">首页</option>
        <option value="account">登录后的主页</option>
        <option value="results">成绩查询页</option>
        <option value="guide">报名指南</option>
        <option value="exams">考试安排</option>
        <option value="news">通知公告</option>
        <option value="help">常见问题</option>
      </select>
    </label>
    <span id="copy-editor-status" class="copy-editor-status">已保存</span>
    <span class="copy-editor-break" aria-hidden="true"></span>
    <button type="button" data-editor-action="save">保存</button>
    <button type="button" data-editor-action="add-image">添加图片</button>
    <button type="button" data-editor-action="export">导出内容</button>
    <button type="button" data-editor-action="import">导入内容</button>
    <button type="button" data-editor-action="reset-page">恢复本页</button>
    <button type="button" data-editor-action="exit">退出编辑</button>
    <input id="copy-editor-image" type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden>
    <input id="copy-editor-import" type="file" accept="application/json,.json" hidden>`;
  document.body.append(toolbar);
}

function applyEditableCopy(page) {
  recoveredCopyCount = page === 'results' ? migrateLegacyResultLayout() : 0;
  bindCopyRoot(document.querySelector('.demo-notice button:first-child'), 'global:notice-contact');
  bindCopyRoot(document.querySelector('.demo-notice > strong'), 'global:notice-label');
  bindCopyRoot(document.querySelector('.demo-notice button:last-child'), 'global:notice-language');
  bindCopyRoot(document.querySelector('.header-row'), 'global:header');
  bindCopyRoot(document.querySelector('.main-nav'), 'global:navigation');
  bindCopyRoot(document.querySelector('.site-footer'), 'global:footer');
  bindCopyRoot(document.querySelector('#login-dialog'), 'global:dialog');
  bindCopyRoot(view, `page:${page}`);
  renderSavedImages(page);
  createEditorToolbar();
  const pageSelect = document.querySelector('#copy-editor-page');
  if (pageSelect) pageSelect.value = page;
  if (recoveredCopyCount) {
    localStorage.setItem(contentStorageKey, JSON.stringify(contentOverrides));
    const status = document.querySelector('#copy-editor-status');
    if (status) status.textContent = `已找回 ${recoveredCopyCount} 处旧版文字`;
    notify(`已找回 ${recoveredCopyCount} 处此前保存的文字`);
  }
}

function exportContent() {
  const payload = JSON.stringify({
    format: 'course-demo-content-v2',
    exportedAt: new Date().toISOString(),
    content: contentOverrides,
    images: imageOverrides
  }, null, 2);
  const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'course-demo-content.json';
  link.click();
  URL.revokeObjectURL(url);
  notify('文字与图片配置已导出');
}

async function importContent(file) {
  const previousContent = contentOverrides;
  const previousImages = imageOverrides;
  try {
    const payload = JSON.parse(await file.text());
    if (!['course-demo-content-v1', 'course-demo-content-v2'].includes(payload.format) || !payload.content || typeof payload.content !== 'object') throw new Error('invalid format');
    const importedImages = payload.format === 'course-demo-content-v1' ? imageOverrides : (Array.isArray(payload.images) ? payload.images.filter(item =>
      item && typeof item.id === 'string' && typeof item.page === 'string' && typeof item.dataUrl === 'string' && item.dataUrl.startsWith('data:image/')
    ).slice(0, 40).map(item => ({
      id: item.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || imageId(),
      page: pages[item.page] ? item.page : 'home',
      anchorKey: typeof item.anchorKey === 'string' ? item.anchorKey : '',
      dataUrl: item.dataUrl,
      alt: typeof item.alt === 'string' ? item.alt.slice(0, 200) : '用户添加的图片',
      caption: typeof item.caption === 'string' ? item.caption.slice(0, 1000) : '',
      size: ['small', 'medium', 'large', 'full'].includes(item.size) ? item.size : 'medium',
      createdAt: Number(item.createdAt) || Date.now()
    })) : []);
    contentOverrides = payload.content;
    imageOverrides = importedImages;
    localStorage.removeItem(resultLayoutMigrationKey);
    if (!saveImages()) throw new Error('storage full');
    saveContent('文字与图片配置已导入');
    render(currentPage());
  } catch {
    contentOverrides = previousContent;
    imageOverrides = previousImages;
    notify('无法导入：文件格式错误或浏览器保存空间不足');
  }
}

function openLogin() {
  if (signedIn) {
    go('account');
    return;
  }
  if (typeof loginDialog.showModal === 'function') loginDialog.showModal();
  else {
    signedIn = true;
    sessionStorage.setItem('course-demo-session', 'active');
    go('account');
  }
}

function pageShell(title, subtitle, body) {
  return `<div class="page-shell shell">
    <section class="page-heading"><h1>${title}</h1><p>${subtitle}</p></section>
    ${body}
  </div>`;
}

function safeCallout() {
  return `<div class="safe-callout"><strong>课程演示：</strong><span>本页不连接真实考试系统，不收集个人信息，显示的身份、场次、编号和成绩均为虚构。</span></div>`;
}

function homePage() {
  return `<section class="hero">
      <div class="shell hero-inner"><div class="hero-copy">
        <span class="eyebrow">LANGUAGE TEST · COURSE DEMO</span>
        <h1>语言能力考试<br>备考冲刺计划</h1>
        <p>从了解考试到模拟报名，在一处完成全部课程演示流程。</p>
        <div class="hero-actions"><button class="primary" data-page="guide">了解报名流程</button> <button class="outline" data-page="exams">查看考试安排</button></div>
      </div></div>
    </section>
    <div class="promo-strip"><span>完成演示报名，即可体验账户中心与虚构成绩查询</span> <button data-action="login">进入演示账户</button></div>
    <div class="shell home-body">
      <section class="process-panel">
        <h2 class="section-title">语言考试报名流程</h2>
        <div class="process-steps">
          <div class="process-step"><span class="process-icon">♟</span><p>进入演示账户</p></div><span class="process-arrow">➜</span>
          <div class="process-step"><span class="process-icon">¥</span><p>预付考试费</p></div><span class="process-arrow">➜</span>
          <div class="process-step"><span class="process-icon">✓</span><p>报名并确认</p></div>
        </div>
        <div class="process-actions"><button data-action="login">登录演示账户</button><button data-page="guide">查看报名指南</button></div>
      </section>
      <section class="card-grid">
        <article class="info-card"><h2>考试信息</h2><div class="link-list"><button data-page="exams">考试安排</button><button data-page="guide">考试介绍</button><button data-page="results">成绩查询</button><button data-page="help">考试帮助</button></div></article>
        <article class="info-card purple"><h2>关注考试动态</h2><p>了解课程演示中的报名规则、考试日期与准备事项。</p><div class="round-links"><span>消息</span><span>指南</span><span>问答</span></div></article>
        <article class="info-card green"><h2>最新通知</h2><ul class="news-list"><li>2027 年第一季度演示场次已发布</li><li>机考模拟流程现已开放体验</li><li>成绩页面新增打印预览</li></ul><button class="outline" data-page="news">查看更多</button></article>
        <article class="info-card red"><h2>学术类语言考试</h2><p>适用于展示学术英语能力评估的课程场景。</p><button class="primary" data-page="exams">机考报名</button></article>
        <article class="info-card red"><h2>签证类语言考试</h2><p>独立模拟签证与移民用途的考试报名流程。</p><button class="primary" data-page="exams">机考报名</button></article>
        <article class="info-card red"><h2>生活技能类考试</h2><p>浏览虚构考点、日期与考试说明。</p><button class="secondary" data-page="exams">查看场次</button></article>
      </section>
    </div>`;
}

function guidePage() {
  const body = `${safeCallout()}
    <section class="panel"><div class="panel-title">报名步骤</div><div class="panel-body">
      <ol class="timeline"><li><strong>进入演示账户</strong><br>点击按钮即可使用虚构身份，不需要注册或输入密码。</li><li><strong>查看考试安排</strong><br>按城市、考试类型和月份筛选虚构场次。</li><li><strong>提交演示报名</strong><br>报名只写入当前浏览器，不会产生费用。</li><li><strong>查看账户与成绩</strong><br>在考生账户中查看报名状态及虚构成绩。</li></ol>
      <button class="primary" data-page="exams">开始选择场次</button>
    </div></section>
    <section class="panel"><div class="panel-title">演示费用说明</div><div class="panel-body"><p>页面中的价格仅用于还原考试报名业务流程，不会调用支付服务，也不会创建订单。</p></div></section>`;
  return pageShell('报名指南', '四步体验完整的课程演示报名流程', body);
}

function examCard(exam) {
  const booked = bookings.includes(exam.id);
  return `<article class="exam-card" data-city="${exam.city}" data-type="${exam.type}" data-month="${exam.date.slice(0, 7)}">
    <div><span class="tag">${exam.type}</span> <span class="tag open">剩余 ${exam.seats} 位</span><h3>${exam.center}</h3><p>${exam.date} · ${exam.time} · ${exam.mode}</p></div>
    <div><p>考试费（演示）</p><strong>${exam.fee}</strong><p>场次编号 ${exam.id}</p></div>
    <button class="${booked ? 'danger' : 'primary'}" data-action="${booked ? 'cancel-booking' : 'book'}" data-id="${exam.id}">${booked ? '取消演示报名' : '选择此场次'}</button>
  </article>`;
}

function examsPage() {
  const body = `${safeCallout()}
    <section class="panel"><div class="panel-title">查找演示场次</div><div class="panel-body">
      <div class="filters">
        <div class="field"><label for="city-filter">城市</label><select id="city-filter"><option value="">全部城市</option>${[...new Set(exams.map(x => x.city))].map(x => `<option>${x}</option>`).join('')}</select></div>
        <div class="field"><label for="type-filter">考试类型</label><select id="type-filter"><option value="">全部类型</option>${[...new Set(exams.map(x => x.type))].map(x => `<option>${x}</option>`).join('')}</select></div>
        <div class="field"><label for="month-filter">月份</label><select id="month-filter"><option value="">全部月份</option><option value="2027-01">2027 年 1 月</option><option value="2027-02">2027 年 2 月</option><option value="2027-03">2027 年 3 月</option></select></div>
        <button class="secondary" data-action="filter-exams">筛选</button>
      </div>
      <div class="exam-list">${exams.map(examCard).join('')}</div>
    </div></section>`;
  return pageShell('考试安排', '选择城市、考试类型和日期，体验模拟报名', body);
}

function candidateSummary(section = 'results') {
  const onAccount = section === 'account';
  return `<section class="account-summary">
    <div class="candidate-main"><h1><span>语言考试服务网站</span> <small>· 课程演示</small></h1><div class="candidate-grid${onAccount ? ' account-candidate-grid' : ''}">
      <div><small>演示 ID</small><strong>DEMO-001</strong></div><div><small>姓名（中文）</small><strong>示例考生</strong></div><div><small>姓名（英文）</small><strong>DEMO USER</strong></div>${onAccount ? '<div><small>账户余额</small><strong class="account-balance">¥0.00 <button data-action="demo-message" data-message="课程演示不提供真实充值。">充值</button></strong></div>' : ''}
    </div></div>
    <aside class="account-side">${onAccount ? '<button data-action="demo-message" data-message="个人信息均为虚构演示数据。">● 个人信息</button><button data-action="demo-message" data-message="财务信息为虚构演示，不连接支付系统。">▣ 财务信息</button>' : '<button data-page="account">⌂ 我的主页</button><button data-page="results">▣ 成绩信息</button>'}<button data-action="logout">⏻ 退出登录</button></aside>
  </section>`;
}

function scoreGrid(values) {
  const labels = ['听力', '阅读', '写作', '口语', '总成绩'];
  return `<div class="score-table">${labels.map(x => `<div>${x}</div>`).join('')}${values.map(x => `<div class="score-value">${x}</div>`).join('')}</div>`;
}

function resultCard(score, index) {
  const registrationNumber = index === 0 ? 'DEMO-REG-21916414' : 'DEMO-REG-21886573';
  const deliveryDate = index === 0 ? '2027-01-22' : '2026-11-20';
  const trackingNumber = index === 0 ? 'DEMO-SF-516347' : 'DEMO-SF-512355';
  return `<article class="result-card">
    <div class="result-card-title">考试信息 ${index + 1} · 虚构演示记录</div>
    <dl>
      <div class="result-row"><dt>考试</dt><dd>学术英语能力考试（课程演示）</dd></div>
      <div class="result-row"><dt>笔试方式</dt><dd>▣ ${score.mode}</dd></div>
      <div class="result-row"><dt>笔试日期</dt><dd>${score.date} · 上午场</dd></div>
      <div class="result-row"><dt>口试方式</dt><dd>▣ 视频通话口试（演示）</dd></div>
      <div class="result-row"><dt>考点名称</dt><dd><span class="center-name">${score.center}</span><br><span style="color:#d8202f">请注意：本考点与地址均为虚构。</span></dd></div>
      <div class="result-row"><dt>考试类型</dt><dd>学术类</dd></div>
      <div class="result-row number-pair"><dt>考号</dt><dd>${score.number}</dd><dt class="registration-label">注册号（用于考试报名注册过程）</dt><dd class="registration-value">${registrationNumber}</dd></div>
      <div class="result-row"><dt>出席 / 缺席</dt><dd>出席</dd></div>
      <div class="result-row"><dt>考试成绩</dt><dd>${scoreGrid(score.values)}<p>成绩单证书号：${score.certificate}</p><div class="blue-note"><strong>重要提示：</strong><ul><li>本页成绩仅用于课程演示，不具备证明效力；</li><li>所有编号均为虚构，不对应任何真实考生；</li><li>真实成绩请通过考试机构官方渠道查询。</li></ul></div></dd></div>
      <div class="result-row"><dt>成绩复议</dt><dd>演示记录不提供真实复议</dd></div>
      <div class="result-row delivery-row"><dt>成绩单寄送状态</dt><dd><div class="delivery-table"><div><span>寄送日期</span><span>${deliveryDate}</span></div><div><span>快递单号</span><span>${trackingNumber}</span></div><p>课程演示不连接快递服务，不提供真实物流查询、客服电话或公众号。</p></div></dd></div>
      <div class="result-row delivery-row"><dt>成绩单寄送地址</dt><dd><div class="delivery-table address-table"><div><span>邮寄地址</span><span>虚构城市演示区语言学习路 1 号</span></div><div><span>邮政编码</span><span>000000</span></div><div><span>手机号码</span><span>138****0000</span></div><div><span>座机号码</span><span>—</span></div><p>课程演示不收集或保存真实寄送地址。</p></div></dd></div>
    </dl>
    <div class="result-actions result-row"><dt></dt><dd><button class="secondary" data-action="print">打印演示成绩页</button></dd></div>
  </article>`;
}

function signedOutPrompt(target) {
  return pageShell(target === 'results' ? '成绩查询' : '考生账户', '请先进入虚构考生账户', `${safeCallout()}<section class="panel"><div class="panel-body"><h2>无需账号与密码</h2><p>使用内置虚构身份即可体验完整页面。</p><button class="primary" data-action="login">进入演示账户</button></div></section>`);
}

function resultsPage() {
  if (!signedIn) return signedOutPrompt('results');
  return `<div class="page-shell shell">${candidateSummary('results')}<section class="results-wrap"><h1>查看成绩</h1>${scores.map(resultCard).join('')}</section></div>`;
}

function accountPage() {
  if (!signedIn) return signedOutPrompt('account');
  return `<div class="page-shell shell account-home">${candidateSummary('account')}
    <section class="account-notices">
      <h2><span aria-hidden="true">◖</span> 重要通知</h2>
      <article class="notice-row"><div><h3>♧ 考生入场须知</h3><p>查看虚构考点的入场时间、证件与考试用品说明。</p></div><button data-action="demo-message" data-message="这是课程演示入场须知，不代表真实考试要求。">查看详情</button></article>
      <article class="notice-row"><div><h3>⊕ 您的账户余额</h3><p>您的演示账户余额为 <em>0</em>，课程演示不会产生真实充值或扣款。</p></div><button data-action="demo-message" data-message="课程演示不提供真实充值。">充值</button></article>
      <article class="notice-row"><div><h3>▦ 报考信息</h3><p>您有 <em>${scores.length}</em> 场已结束的虚构考试，另有 <em>${bookings.length}</em> 场演示报名。</p></div><button data-page="results">查看详情</button></article>
      <article class="notice-row"><div><h3>☑ 信息使用选择</h3><p>本站不收集市场推广授权或真实联系方式，所有选项仅展示界面流程。</p></div><button data-action="demo-message" data-message="演示站点不会收集或提交任何授权信息。">填写/查看</button></article>
      <article class="notice-row"><div><h3>▧ 备考资源</h3><p>浏览课程演示中的备考计划、考试说明与常见问题。</p></div><button data-page="guide">进入备考页面</button></article>
    </section>

    <section class="account-exam-grid" aria-label="考试报名入口">
      <article class="account-exam-card"><h2>学术类语言考试</h2><div class="account-card-links"><span>● 考试介绍</span><span>● 考点查询</span><span>● 备考指南</span><span>● 考试当天</span></div><button class="seat-link" data-page="exams">⌕ 考位查询</button><button class="card-cta" data-page="exams">机考报名</button></article>
      <article class="account-exam-card"><h2>签证及移民类<br>语言考试</h2><div class="account-card-links"><span>● 考试介绍</span><span>● 考点查询</span><span>● 备考指南</span><span>● 考试当天</span></div><button class="seat-link" data-page="exams">⌕ 考位查询</button><button class="card-cta" data-page="exams">机考报名</button></article>
      <article class="account-exam-card"><h2>生活技能类<br>语言考试</h2><div class="account-card-links"><span>● 考试介绍</span><span>● 考点查询</span><span>● 备考指南</span><span>● 考试当天</span></div><button class="seat-link" data-page="exams">⌕ 考位查询</button><button class="card-cta teal" data-page="exams">报名</button></article>
    </section>

    <section class="account-service-grid">
      <article class="service-card"><h2>考前服务</h2><div class="service-items"><button data-page="exams"><span>▣</span>查看演示报名</button><button data-action="demo-message" data-message="课程演示不提供代金券绑定。"><span>¥</span>绑定代金券</button><button data-page="guide"><span>♜</span>备考冲刺</button></div></article>
      <article class="service-card"><h2>考后服务</h2><div class="service-items two"><button data-page="results"><span>TRF</span>查看成绩</button><button data-action="demo-message" data-message="课程演示不会寄送真实成绩单。"><span>✉</span>成绩单寄送</button></div></article>
    </section>
  </div>`;
}

function newsPage() {
  return pageShell('通知公告', '课程演示内容，不代表真实考试安排', `${safeCallout()}<section class="panel"><div class="panel-body"><ol class="timeline"><li><strong>2026-11-28</strong><br>课程演示站点完成首页与成绩页视觉升级。</li><li><strong>2026-11-20</strong><br>2027 年第一季度虚构考试场次发布。</li><li><strong>2026-11-10</strong><br>新增移动端布局与打印样式。</li></ol></div></section>`);
}

function helpPage() {
  return pageShell('常见问题', '关于课程演示站点的功能与安全说明', `<section class="panel faq"><div class="panel-body">
    <details open><summary>这是考试机构官方网站吗？</summary><p>不是。这是独立课程作业，未获得任何考试机构授权，也不提供真实服务。</p></details>
    <details><summary>是否需要注册或输入密码？</summary><p>不需要。点击“进入演示账户”即可使用内置虚构身份。</p></details>
    <details><summary>报名会扣款吗？</summary><p>不会。演示报名仅保存在当前浏览器的 localStorage 中。</p></details>
    <details><summary>成绩真实吗？</summary><p>不真实。所有成绩、证书号、考号和场次均为虚构。</p></details>
    <details><summary>怎样清除演示数据？</summary><p>退出账户会结束会话；取消报名会清除对应的浏览器本地记录。</p></details>
  </div></section>`);
}

const pages = { home: homePage, guide: guidePage, exams: examsPage, results: resultsPage, account: accountPage, news: newsPage, help: helpPage };

function currentPage() {
  const page = location.hash.replace('#/', '');
  return pages[page] ? page : 'home';
}

function render(page = currentPage()) {
  selectedImageAnchorKey = '';
  view.innerHTML = pages[page]();
  document.querySelectorAll('[data-auth-nav]').forEach(button => { button.hidden = !signedIn; });
  applyEditableCopy(page);
  document.querySelectorAll('.nav-row [data-page]').forEach(button => button.classList.toggle('active', button.dataset.page === page));
  nav.classList.remove('open');
  menuButton.setAttribute('aria-expanded', 'false');
  const pageTitles = { home: '语言考试服务中心', guide: '报名指南', exams: '考试安排', results: '查看成绩', account: '我的主页', news: '通知公告', help: '常见问题' };
  document.title = `${pageTitles[page] || '课程演示'}｜课程演示`;
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function go(page) {
  if (location.hash === `#/${page}`) render(page);
  else location.hash = `#/${page}`;
}

function filterExams() {
  const city = document.querySelector('#city-filter').value;
  const type = document.querySelector('#type-filter').value;
  const month = document.querySelector('#month-filter').value;
  let visible = 0;
  document.querySelectorAll('.exam-card').forEach(card => {
    const show = (!city || card.dataset.city === city) && (!type || card.dataset.type === type) && (!month || card.dataset.month === month);
    card.hidden = !show;
    if (show) visible += 1;
  });
  notify(`找到 ${visible} 个演示场次`);
}

document.addEventListener('click', event => {
  if (!editorMode) return;
  const imageButton = event.target.closest('[data-image-action]');
  if (imageButton) {
    event.preventDefault();
    event.stopPropagation();
    updateImage(imageButton.dataset.imageId, imageButton.dataset.imageAction);
    return;
  }

  const editorButton = event.target.closest('[data-editor-action]');
  if (editorButton) {
    event.preventDefault();
    event.stopPropagation();
    const action = editorButton.dataset.editorAction;
    if (action === 'save' && saveImages()) {
      saveContent('文字与图片已保存到当前浏览器');
    }
    if (action === 'add-image') {
      if (!selectedImageAnchorKey) notify('未选择文字位置，图片将添加到当前页面底部');
      document.querySelector('#copy-editor-image').click();
    }
    if (action === 'export') exportContent();
    if (action === 'import') document.querySelector('#copy-editor-import').click();
    if (action === 'reset-page' && confirm('恢复当前页面、公共区域文字并删除本页添加的图片？这些浏览器本地修改将被清除。')) {
      const pagePrefix = `page:${currentPage()}:`;
      contentOverrides = Object.fromEntries(Object.entries(contentOverrides).filter(([key]) => !key.startsWith(pagePrefix) && !key.startsWith('global:')));
      imageOverrides = imageOverrides.filter(item => item.page !== currentPage());
      saveImages();
      saveContent('当前页面文字与图片已恢复默认');
      render(currentPage());
    }
    if (action === 'exit') {
      if (saveImages()) {
        saveContent('文字与图片修改已保存');
        location.href = `${location.pathname}${location.hash || '#/home'}`;
      }
    }
    return;
  }

  const editable = event.target.closest('[data-copy-key]');
  if (editable) {
    event.stopPropagation();
    if (editable.tagName === 'BUTTON') event.preventDefault();
    document.querySelectorAll('.image-anchor-selected').forEach(element => element.classList.remove('image-anchor-selected'));
    selectedImageAnchorKey = '';
    if (view.contains(editable)) {
      selectedImageAnchorKey = editable.dataset.copyKey;
      editable.classList.add('image-anchor-selected');
      const status = document.querySelector('#copy-editor-status');
      if (status) status.textContent = '已选择插图位置';
    }
    editable.focus();
  }
}, true);

document.addEventListener('input', event => {
  if (!editorMode) return;
  if (event.target.dataset.imageCaption) {
    const item = imageOverrides.find(image => image.id === event.target.dataset.imageCaption);
    if (!item) return;
    item.caption = getEditableText(event.target);
    saveImages();
    return;
  }
  if (!event.target.dataset.copyKey) return;
  contentOverrides[event.target.dataset.copyKey] = getEditableText(event.target);
  localStorage.setItem(contentStorageKey, JSON.stringify(contentOverrides));
  const status = document.querySelector('#copy-editor-status');
  if (status) status.textContent = '已自动保存';
});

document.addEventListener('change', event => {
  if (event.target.id === 'copy-editor-page') {
    const page = event.target.value;
    if ((page === 'account' || page === 'results') && !signedIn) {
      signedIn = true;
      sessionStorage.setItem('course-demo-session', 'active');
    }
    go(page);
    return;
  }
  if (event.target.id === 'copy-editor-image' && event.target.files?.length) {
    addImageFiles(event.target.files);
    event.target.value = '';
    return;
  }
  if (event.target.id !== 'copy-editor-import' || !event.target.files?.[0]) return;
  importContent(event.target.files[0]);
});

document.addEventListener('click', event => {
  const pageButton = event.target.closest('[data-page]');
  if (pageButton) {
    go(pageButton.dataset.page);
    return;
  }

  const actionButton = event.target.closest('[data-action]');
  if (!actionButton) return;
  const action = actionButton.dataset.action;

  if (action === 'menu') {
    const open = nav.classList.toggle('open');
    menuButton.setAttribute('aria-expanded', String(open));
  }
  if (action === 'login') openLogin();
  if (action === 'confirm-login') {
    signedIn = true;
    sessionStorage.setItem('course-demo-session', 'active');
    loginDialog.close();
    go('account');
    notify('已进入虚构考生账户');
  }
  if (action === 'logout') {
    signedIn = false;
    sessionStorage.removeItem('course-demo-session');
    go('home');
    notify('已退出演示账户');
  }
  if (action === 'filter-exams') filterExams();
  if (action === 'demo-message') notify(actionButton.dataset.message || '此功能仅用于课程演示');
  if (action === 'book') {
    if (!signedIn) {
      openLogin();
      notify('请先进入演示账户');
      return;
    }
    const id = actionButton.dataset.id;
    if (!bookings.includes(id)) bookings.push(id);
    saveBookings();
    render('exams');
    notify('演示报名已保存到当前浏览器');
  }
  if (action === 'cancel-booking') {
    bookings = bookings.filter(id => id !== actionButton.dataset.id);
    saveBookings();
    render(currentPage());
    notify('已取消演示报名');
  }
  if (action === 'print') window.print();
});

window.addEventListener('hashchange', () => render());
loadPublishedContent().finally(() => render());
