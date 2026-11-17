import {imageLink} from '../../media.js';

export const datavizProject = {
  number: '04', slug: 'data-visualization', title: '数据可视化',
  description: '南京历史人文、国考数据、广彩瓷器、洛杉矶犯罪与考研择校五组可视化作品。'
};

const base = 'cases/dataviz/media/';
const sizes = {
  'nanjing-people': [1245,627], 'nanjing-events': [1242,625],
  'nanjing-books': [865,435], 'nanjing-relation-detail': [274,301],
  'civil-full': [3137,4096], 'civil-overview': [3010,1770],
  'civil-trends': [3010,973], 'civil-hotspots': [3010,820],
  'ceramics-overview': [1018,1138], 'ceramics-colors': [1836,1960],
  'ceramics-patterns': [1023,1703], 'ceramics-craft': [1830,855],
  'crime-relations': [1827,881], 'crime-map': [1837,880],
  'crime-demographics': [1832,821], 'study-overview': [1074,630],
  'study-filter': [949,637], 'study-compare': [885,616],
  'study-workflow': [508,1256]
};
const sections = [
  ['nanjing','01','南京历史人文'], ['civil','02','国考数据'],
  ['ceramics','03','广彩瓷器'], ['crime','04','洛杉矶犯罪'],
  ['study','05','考研择校']
];
const picture = (name, alt, caption, className = '', eager = false) => {
  const [width,height] = sizes[name];
  return `<figure class="dv-figure ${className}">${imageLink({
    src: base + name + (name === 'study-workflow' ? '.svg' : '.webp'),
    alt,width,height,className:'dv-image',eager
  })}<figcaption>${caption}</figcaption></figure>`;
};
const head = (number, label, title, description, tags) => `
  <header class="dv-section-head"><div class="dv-section-title"><span class="dv-number">${number}</span><div><p class="dv-kicker">${label}</p><h2>${title}</h2></div></div>
  <div class="dv-section-description"><p>${description}</p><ul class="dv-tags" aria-label="图表与内容类型">${tags.map(t=>`<li>${t}</li>`).join('')}</ul></div></header>`;

export function renderDatavizCase() {
  return `<div class="dv-case">
    <header class="dv-cover" id="dv-top">
      <div class="dv-cover-copy"><p class="dv-kicker">作品锦集 / DATA VISUALIZATION</p><h1>数据可视化</h1>
      <p class="dv-lead">收录历史人文、公共考试、传统工艺与城市犯罪等主题，展示关系网络、时间序列、地理分布与多维数据比较的设计。</p>
      <div class="dv-cover-meta"><span>网页设计与开发</span><span>信息图设计</span><span>5 组作品</span></div>
      <a class="dv-cover-link" href="#dv-nanjing" data-dv-jump="dv-nanjing">浏览作品 <span aria-hidden="true">↓</span></a></div>
      <div class="dv-cover-art" aria-hidden="true">
        <div class="dv-art-main"><img src="${base}previews/nanjing-people.webp" width="1245" height="627" alt=""><span>南京历史人文 · 人物关系</span></div>
        <div class="dv-art-bottom"><div class="dv-art-ceramics"><img src="${base}previews/ceramics-patterns.webp" width="1023" height="1703" alt=""><span>广彩瓷器 · 纹样分类</span></div><div class="dv-art-civil"><img src="${base}previews/civil-overview.webp" width="3010" height="1770" alt=""><span>国考数据 · 地区分布</span></div></div>
      </div>
    </header>

    <nav class="dv-toc" aria-label="可视化作品目录"><span class="dv-toc-label">作品目录</span><div class="dv-toc-links">${sections.map(([id,n,title])=>`<a href="#dv-${id}" data-dv-jump="dv-${id}"><span>${n}</span>${title}</a>`).join('')}</div></nav>

    <section class="dv-section dv-nanjing" id="dv-nanjing" aria-labelledby="dv-nanjing-title">
      ${head('01','历史人文 / 网页设计与开发','南京历史人文可视化','基于南京历史人文数据，从历史人物、历史事件与历史古籍三个维度组织内容，并以星空、山水与花朵作为对应的视觉表达。',['关系网络','时间分布','符号编码'])}
      <div class="dv-nanjing-main">${picture('nanjing-people','繁星之景：南京历史人物关系可视化界面','繁星之景 · 金陵历史人物','',true)}</div>
      <div class="dv-reading"><div><h3>人物之间的关系</h3><p>以星空组织人物节点，将不同人物的关联呈现在同一画面中；图例与局部放大视图补充关系的阅读方式。</p></div>${picture('nanjing-relation-detail','人物节点与连接关系的局部细节','关系网络局部','dv-detail-figure')}</div>
      <div class="dv-grid dv-grid-two">
        <div>${picture('nanjing-events','山水之景：以不同山形表现南京历史事件的时间分布','山水之景 · 金陵历史事件')}<div class="dv-caption-copy"><h3>事件的时间分布</h3><p>将不同历史事件转化为山形，沿时间顺序展开，呈现事件在不同时期的分布。</p></div></div>
        <div>${picture('nanjing-books','百花之景：以花朵符号表现南京历史古籍','百花之景 · 金陵历史古籍')}<div class="dv-caption-copy"><h3>古籍的数量与流传</h3><p>使用不同形态的花朵编码古籍信息，通过符号与时间位置共同呈现古籍的数量和流传情况。</p></div></div>
      </div>
    </section>

    <section class="dv-section dv-civil" id="dv-civil" aria-labelledby="dv-civil-title">
      ${head('02','公共考试 / 信息图设计','国考数据可视化','基于考试数据与网络信息整理 2024 年国考相关内容，分为报考情况、历史趋势和热点指数三个板块，结合地图、图表与词云进行展示。',['地理分布','趋势比较','热点词云'])}
      <div class="dv-feature-label"><span>01 / 报考情况</span><h3>地区、岗位与报考数量</h3><p>地图与环形柱状图组合呈现地区分布，配合竞争比例、热门岗位和分数分布进行比较。</p></div>
      ${picture('civil-overview','2024年国考报考情况：地区竞争比例、岗位与报考数量、热门地区岗位和成绩分布','2024 年国考报考情况一览')}
      <div class="dv-feature-label"><span>02 / 历史趋势</span><h3>招考规模与结构变化</h3><p>以柱状图、折线图和多年份比较，展示招考人数、学历要求和专业竞争情况。</p></div>
      ${picture('civil-trends','国考历史趋势：招考岗位和人数变化、学历变化及专业竞争力比较','国考历史趋势变化')}
      <div class="dv-feature-label"><span>03 / 热点指数</span><h3>关注度随时间的变化</h3><p>将关键词搜索指数与热点词云并置，展示国考相关话题的热度分布。</p></div>
      ${picture('civil-hotspots','国考热点指数：关键词搜索趋势与热点词云','国考热点指数')}
      <details class="dv-original"><summary>查看完整信息图 <span aria-hidden="true">＋</span></summary>${picture('civil-full','国家公务员考试数据可视化完整信息图','完整信息图 · 点击可放大','dv-poster')}</details>
    </section>

    <section class="dv-section dv-ceramics" id="dv-ceramics" aria-labelledby="dv-ceramics-title">
      ${head('03','传统工艺 / 网页设计与开发','广彩瓷器可视化','基于广州彩瓷相关数据，对器形、图案纹样、制作流程与色彩进行可视化展示，组织广彩的知识背景与工艺内容。',['器形分类','纹样层级','色彩流向'])}
      <div class="dv-grid dv-ceramics-grid">
        <div class="dv-ceramics-left">${picture('ceramics-overview','广彩瓷器器形分类、历史时间线与传承人信息','器形与历史 · 分类、时间线与人物')}${picture('ceramics-colors','广彩瓷器制作工具、传统色板及色彩使用流向图','工具与色彩 · 色板及色彩使用流向')}</div>
        <div class="dv-ceramics-right">${picture('ceramics-patterns','广彩瓷器纹饰结构、花卉纹样及旭日图分类','图案与纹样 · 结构分解及层级分类')}<div class="dv-ceramics-note"><h3>纹样结构与分类</h3><p>将边框、花卉与主题纹饰逐层展开，以旭日图表达分类层级，并用比例图补充纹样之间的关系。</p></div></div>
      </div>
      <div class="dv-craft"><div><p class="dv-kicker">制作流程</p><h3>工艺步骤的图解</h3><p>制作过程以插画与文字配合呈现，让工具、操作与工序能够对应阅读。</p></div>${picture('ceramics-craft','广彩瓷器制作工序插画：手持画笔进行起稿','工艺展示 · 起稿步骤')}</div>
    </section>

    <section class="dv-section dv-crime" id="dv-crime" aria-labelledby="dv-crime-title">
      ${head('04','城市数据 / 网页设计与开发','洛杉矶犯罪数据可视化','基于洛杉矶警方公布的犯罪与逮捕数据，从犯罪与武器的关联、犯罪地点分布及人口分布三个方面展开，呈现不同维度下的数据关系。',['桑基图','地理热力','人口分布'])}
      <div class="dv-crime-block"><div class="dv-inline-caption"><span>01</span><div><h3>犯罪类型与武器关联</h3><p>通过排行与桑基图并置，连接犯罪类型和武器使用类别。</p></div></div>${picture('crime-relations','洛杉矶犯罪类型排行、犯罪与武器关联桑基图及武器类型排行','犯罪类型与武器关联')}</div>
      <div class="dv-crime-block"><div class="dv-inline-caption"><span>02</span><div><h3>犯罪地点与逮捕分布</h3><p>对照各区域的犯罪与逮捕比例，并在地理空间中查看分布。</p></div></div>${picture('crime-map','洛杉矶各地区犯罪与逮捕比例环形图及地理分布图','区域比例与地理分布')}</div>
      <div class="dv-crime-block"><div class="dv-inline-caption"><span>03</span><div><h3>人口与时间维度</h3><p>结合年龄分布、类别分布与时间热力矩阵，从人口和时间维度补充观察。</p></div></div>${picture('crime-demographics','洛杉矶犯罪数据中的年龄分布及星期与小时热力矩阵','人口分布与时间热力')}</div>
    </section>

    <section class="dv-section dv-study" id="dv-study" aria-labelledby="dv-study-title">
      ${head('05','升学信息 / 可视化界面设计','考研择校可视化','基于历年院校招录数据，从院校层次、学科水平与招录情况等方面组织信息，通过偏好筛选、多视图联动与比较分析辅助择校。',['偏好筛选','多视图联动','院校比较'])}
      <div class="dv-study-layout"><div class="dv-study-main">
        ${picture('study-overview','考研院校学科水平与招录人数的主视图及视觉编码说明','主视图 · 院校学科水平与招录人数')}
        ${picture('study-filter','考研择校偏好设置、院校排序与主视图之间的联动关系','偏好设置 · 筛选、排序与视图联动')}
        ${picture('study-compare','考研专业招录情况、对比分析视图与院校信息','专业招录 · 分布比较与院校信息')}
      </div><aside class="dv-study-flow"><h3>择校分析路径</h3><ol><li><span>01</span>根据报考意向筛选数据</li><li><span>02</span>浏览筛选结果并聚焦</li><li><span>03</span>比较院校水平与招录情况</li><li><span>04</span>分析报考难度</li><li><span>05</span>综合评估多个报考目标</li></ol>${picture('study-workflow','考研择校原始交互流程图','原方案交互流程','dv-flow-original')}</aside></div>
      <a class="dv-related" href="detail.html?work=yanshuju"><div><small>相关作品</small><strong>研数据</strong><span>查看完整的考研信息探索与择校辅助案例</span></div><span aria-hidden="true">↗</span></a>
    </section>
    <div class="dv-case-end"><span>数据可视化 · 5 组作品</span><a href="#dv-top" data-dv-jump="dv-top">返回顶部 ↑</a></div>
  </div>`;
}

export function bindDatavizCase(root) {
  // Headings have stable IDs without coupling the shared shell to this case's navigation.
  root.querySelectorAll('.dv-section').forEach(section => {
    section.querySelector('h2').id = section.id + '-title';
  });
  const scroller = root.closest('.detail-view');
  const toc = root.querySelector('.dv-toc');
  const links = [...toc.querySelectorAll('[data-dv-jump]')];
  const targets = links.map(link => root.querySelector('#' + link.dataset.dvJump));
  let pending = false, current = '';
  const inset = () => document.querySelector('.detail-toolbar').offsetHeight + toc.offsetHeight + 18;
  const update = () => {
    pending = false;
    const edge = scroller.getBoundingClientRect().top + inset() + 24;
    let index = 0;
    targets.forEach((target,i) => {if (target.getBoundingClientRect().top <= edge) index = i;});
    const selected = links[index];
    if (selected.dataset.dvJump === current) return;
    current = selected.dataset.dvJump;
    links.forEach(link => {
      if (link === selected) link.setAttribute('aria-current','location');
      else link.removeAttribute('aria-current');
    });
    const strip = selected.parentElement;
    strip.scrollTo({left:selected.offsetLeft - strip.clientWidth / 2 + selected.offsetWidth / 2,behavior:'instant'});
  };
  const jump = (id, replaceHash = true) => {
    const target = root.querySelector('#' + id);
    if (!target) return;
    const top = id === 'dv-top' ? 0 : scroller.scrollTop + target.getBoundingClientRect().top - scroller.getBoundingClientRect().top - inset();
    scroller.scrollTo({top,behavior:'instant'});
    if (replaceHash) {try {history.replaceState(null,'','#' + id);} catch {}}
    update();
  };
  root.addEventListener('click', event => {
    const link = event.target.closest('[data-dv-jump]');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); jump(link.dataset.dvJump);
  });
  scroller.addEventListener('scroll', () => {
    if (!pending) {pending = true;requestAnimationFrame(update);}
  }, {passive:true});
  new ResizeObserver(update).observe(toc);
  update();
  const initial = location.hash.slice(1);
  if (['dv-top',...targets.map(target=>target.id)].includes(initial)) requestAnimationFrame(()=>jump(initial,false));
}
