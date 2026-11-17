import {imageLink} from '../../media.js';
import sources from './sources.json';

export const gameuiProject={
  number:'05',slug:'game-ui',title:'游戏 UI',
  description:'都市二次元与赛博废土两组角色界面方案，包含布局、组件、图标制作和设计过程。'
};
const base='cases/gameui/media/';
const chapters=[['urban','01','都市二次元'],['system','02','布局与组件'],['wasteland','03','赛博废土'],['icons','04','图标制作'],['process','05','设计过程']];
const picture=(name,alt,caption,extra='',eager=false)=>{
  const item=sources[name];
  return `<figure class="gu-figure ${extra}">${imageLink({src:base+name+'.'+item.format,alt,width:item.width,height:item.height,className:'gu-image',eager})}<figcaption>${caption}</figcaption></figure>`;
};
const heading=(id,number,label,title,text)=>`<header class="gu-section-head"><div class="gu-heading"><span class="gu-number">${number}</span><div><p class="gu-eyebrow">${label}</p><h2 id="gu-${id}-title">${title}</h2></div></div><p class="gu-section-intro">${text}</p></header>`;
const iconSequence=(prefix,label)=>`<div class="gu-icon-row"><h4>${label}</h4><div class="gu-icon-grid">${['低模结构','基础配色','视觉处理','AI 细化'].map((stage,i)=>picture(prefix+'-'+(i+1),label+'：'+stage,String(i+1).padStart(2,'0')+' / '+stage,'gu-icon-figure')).join('')}</div></div>`;

export function renderGameuiCase(){
  return `<div class="gu-case">
    <header class="gu-cover" id="gu-top"><div class="gu-cover-copy"><p class="gu-eyebrow">游戏界面设计 / GAME UI</p><h1>游戏 UI</h1><p class="gu-cover-description">两组角色界面方案，展示从视觉方向、信息布局到组件与图标的设计过程。</p><div class="gu-cover-meta"><span>角色界面</span><span>组件与图标</span><span>2 组方案</span></div><a class="gu-cover-link" href="#gu-urban" data-gu-jump="gu-urban">浏览界面 <span aria-hidden="true">↓</span></a></div>
      <div class="gu-cover-art" aria-hidden="true"><div class="gu-cover-main"><img src="${base}previews/urban-interface.webp" alt="" width="2880" height="1620"><span>01 / 都市二次元 · 角色培养</span></div><div class="gu-cover-secondary"><img src="${base}previews/wasteland-interface.webp" alt="" width="2772" height="1280"><span>02 / 赛博废土 · 角色装备</span></div></div>
    </header>
    <nav class="gu-toc" aria-label="游戏 UI 案例目录"><span class="gu-toc-label">案例目录</span><div class="gu-toc-links">${chapters.map(([id,n,title])=>`<a href="#gu-${id}" data-gu-jump="gu-${id}"><span>${n}</span>${title}</a>`).join('')}</div></nav>

    <section class="gu-section gu-urban" id="gu-urban" aria-labelledby="gu-urban-title">
      ${heading('urban','01','方案一 / 都市 · 二次元 · 潮酷','都市二次元角色界面','将城市、现代生活物件与二次元角色结合，以高饱和色彩、图形化组件和倾斜构图组织角色培养界面。')}
      ${picture('urban-interface','都市二次元角色培养界面：中央人物与摩托车、左侧角色属性和技能、右侧手机形态的队友列表','角色培养界面 · 成品展示','gu-final',true)}
      <p class="gu-source-note">原设计说明：角色与背景图片采用 AIGC 生成。</p>
      <div class="gu-subhead"><div><p class="gu-eyebrow">视觉方向</p><h3>情绪板与色彩</h3></div><p>以都市街景、潮流图形与现代物件作为参考，使用荧光绿与深灰建立主要对比。</p></div>
      <div class="gu-mood-grid">${picture('urban-mood-city','情绪板中的都市建筑与交通场景','都市街景')}${picture('urban-mood-graphic','情绪板中的荧光绿、网格与潮流平面图形','潮流图形')}${picture('urban-mood-desk','情绪板中的手机、耳机与桌面物件','现代生活物件')}</div>
      <div class="gu-palette"><div class="gu-swatch gu-swatch-lime"><span>主要强调色</span><strong>#BFFF00</strong></div><div class="gu-swatch gu-swatch-charcoal"><span>主要深色</span><strong>#333333</strong></div><p>浅色界面底、蓝色与粉色作为辅助，与场景和角色的色彩配合。</p></div>
    </section>

    <section class="gu-section gu-system" id="gu-system" aria-labelledby="gu-system-title">
      ${heading('system','02','方案一 / 信息布局与视觉组件','布局与组件设计','将常用功能、角色信息与队友列表分区，保持中央人物的展示空间；通过统一的字体层级、卡片和图标组织界面内容。')}
      <div class="gu-layout-grid">${picture('urban-layout','都市二次元界面的布局草图：左侧功能和角色信息、中间角色主体、右侧手机与操作区','角色信息与操作区域的布局草图')}<ol class="gu-layout-notes"><li><span>01</span><div><h3>左侧功能与角色信息</h3><p>集中放置功能入口、属性信息与技能模块。</p></div></li><li><span>02</span><div><h3>中央角色主体</h3><p>为人物形象保留展示空间，底部补充战力信息。</p></div></li><li><span>03</span><div><h3>右侧列表与操作区</h3><p>以手机形态组织角色列表，配合两侧的次级操作。</p></div></li></ol></div>
      <div class="gu-subhead"><div><p class="gu-eyebrow">组件拆解</p><h3>信息卡片与拟物元素</h3></div><p>角色属性、技能、队友列表和功能入口使用统一的黑绿配色，手机与线缆元素补充现代生活的视觉线索。</p></div>
      ${picture('urban-components','角色属性面板、技能卡片、功能按钮、队友手机列表与竖向装饰文字的组件集合','都市二次元方案 · 组件集合')}
      <div class="gu-typography"><div><h3>文字层级</h3><p>标题、说明与装饰文字分别承担信息强调、内容阅读和界面氛围的作用。</p></div>${picture('urban-typography','原设计说明中的 UI 字体：标题文本、描述文本和装饰文本','原方案文字层级 · SVG 矢量元素')}</div>
      <div class="gu-subhead"><div><p class="gu-eyebrow">技能图标</p><h3>从低模到视觉细化</h3></div><p>原方案通过低模确定图标结构，再结合配色、图形处理与 AI 绘制补充细节。</p></div>
      ${iconSequence('urban-wheel','轮胎图标')}${iconSequence('urban-blade','刀刃图标')}
    </section>

    <section class="gu-section gu-wasteland" id="gu-wasteland" aria-labelledby="gu-wasteland-title">
      ${heading('wasteland','03','方案二 / 赛博废土风','赛博废土角色界面','以未来科技与废土场景为背景，采用霓虹、网格、电路和机械结构等元素，将装备配置、角色形象与属性信息安排在三个区域。')}
      ${picture('wasteland-interface','赛博废土角色界面：左侧装备与符文、中间人物形象和战力、右侧角色属性','角色装备界面 · 成品展示','gu-final')}
      <p class="gu-source-note">原设计说明：界面背景与人物图片采用 Midjourney 生成。</p>
      <div class="gu-wasteland-notes"><div><span>01 / 装备配置</span><h3>装备、符文与套装</h3><p>左侧以菱形和网格区分装备槽位，并呈现套装切换位置。</p></div><div><span>02 / 角色展示</span><h3>人物、战力与称号</h3><p>中央保留人物的完整展示空间，战力与称号位于角色下方。</p></div><div><span>03 / 属性信息</span><h3>基础属性与战斗属性</h3><p>右侧将信息分组，以颜色和图形区分属性项目与数值。</p></div></div>
      <details class="gu-annotations"><summary>查看界面分区标注 <span aria-hidden="true">＋</span></summary>${picture('wasteland-annotations','赛博废土界面的原始标注：装备栏、副装备与符文、套装切换、战力称号、信息与背包','原方案的界面分区与操作标注')}</details>
      <div class="gu-subhead"><div><p class="gu-eyebrow">场景与人物</p><h3>界面中的图像素材</h3></div><p>以城市背景、人物立绘与头像共同构成角色界面的视觉内容。</p></div>
      <div class="gu-material-grid">${picture('wasteland-scene','赛博废土界面使用的未来城市场景背景','背景场景','gu-material')}${picture('wasteland-character','赛博废土界面使用的黄披风人物立绘','人物立绘','gu-material')}${picture('wasteland-avatar','赛博废土角色头像的局部图像','角色头像','gu-material')}</div>
    </section>

    <section class="gu-section gu-icons" id="gu-icons" aria-labelledby="gu-icons-title">
      ${heading('icons','04','方案二 / 图标设计','武器图标制作过程','从草图确定结构，再经过低模、上色、AI 图生图与应用效果整理，展示同一图标在不同阶段的变化。')}
      <div class="gu-weapon-grid">${[
        ['wasteland-icon-sketch','草图方案','武器图标的线稿结构草图'],
        ['wasteland-icon-model','建立低模','武器图标的灰色低模结构'],
        ['wasteland-icon-color','上色','完成橙黑配色的武器低模'],
        ['wasteland-icon-refined','AI 图生图与细节','经过 AI 图生图细化的橙黑色武器图标'],
        ['wasteland-icon-application','图标应用效果','原方案中的图标应用效果与 200px 尺寸标注']
      ].map(([name,label,alt],i)=>picture(name,alt,`<span>${String(i+1).padStart(2,'0')}</span>${label}`,'gu-weapon')).join('')}</div>
      <div class="gu-tools"><h3>原流程中的工具</h3><dl><div><dt>建模</dt><dd>Spline</dd></div><div><dt>图生图</dt><dd>LIBLIB</dd></div><div><dt>应用示例</dt><dd>200 × 200 px</dd></div></dl><p>工具与尺寸据原设计说明整理，保留草图、低模、上色与细化结果的对应关系。</p></div>
    </section>

    <section class="gu-section gu-process" id="gu-process" aria-labelledby="gu-process-title">
      ${heading('process','05','过程记录 / 两组方案','设计过程与文件整理','保留原素材中的过程画面，将布局草图、组件库、视觉调整与关键词分析作为成品界面的补充。')}
      <div class="gu-process-block"><div class="gu-subhead"><div><p class="gu-eyebrow">都市二次元</p><h3>布局、组件与效果演进</h3></div><p>过程画面包含布局草图、角色与场景组合、组件库和最终界面，呈现各部分逐步整合的过程。</p></div>${picture('urban-process','都市二次元角色界面的设计过程文件：布局草图、角色场景、组件库、图标过程与最终界面','原设计过程文件展示','gu-process-board')}</div>
      <div class="gu-process-block"><div class="gu-subhead"><div><p class="gu-eyebrow">赛博废土</p><h3>关键词与视觉元素分析</h3></div><p>从未来科技、废土、城市化、二次元与赛博朋克等关键词中提取图形线索，并对应到界面纹理、按钮与组件。</p></div>${picture('wasteland-mindmap','赛博废土方案的设计脑图：关键词提取、视觉元素定义和橙蓝色彩方向','原方案设计脑图')}</div>
    </section>
    <div class="gu-case-end"><span>游戏 UI · 两组角色界面方案</span><a href="#gu-top" data-gu-jump="gu-top">返回顶部 ↑</a></div>
  </div>`;
}

export function bindGameuiCase(root){
  const scroller=root.closest('.detail-view'),toc=root.querySelector('.gu-toc');
  const links=[...toc.querySelectorAll('[data-gu-jump]')];
  const targets=links.map(a=>root.querySelector('#'+a.dataset.guJump));
  let current='',pending=false;
  const inset=()=>document.querySelector('.detail-toolbar').offsetHeight+toc.offsetHeight+18;
  const update=()=>{
    pending=false;let selected=0;
    const edge=scroller.getBoundingClientRect().top+inset()+24;
    targets.forEach((el,i)=>{if(el.getBoundingClientRect().top<=edge)selected=i;});
    if(current===links[selected].dataset.guJump)return;
    current=links[selected].dataset.guJump;
    links.forEach((a,i)=>{if(i===selected)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current');});
    const strip=links[selected].parentElement,a=links[selected];
    strip.scrollTo({left:a.offsetLeft-strip.clientWidth/2+a.offsetWidth/2,behavior:'instant'});
  };
  const jump=(id,replace=true)=>{
    const target=root.querySelector('#'+id);if(!target)return;
    const top=id==='gu-top'?0:scroller.scrollTop+target.getBoundingClientRect().top-scroller.getBoundingClientRect().top-inset();
    scroller.scrollTo({top,behavior:'instant'});
    if(replace){try{history.replaceState(null,'','#'+id);}catch{}}
    update();
  };
  root.addEventListener('click',event=>{
    const a=event.target.closest('[data-gu-jump]');
    if(!a||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    event.preventDefault();jump(a.dataset.guJump);
  });
  scroller.addEventListener('scroll',()=>{if(!pending){pending=true;requestAnimationFrame(update);}}, {passive:true});
  new ResizeObserver(update).observe(toc);update();
  const initial=location.hash.slice(1);
  if(['gu-top',...targets.map(el=>el.id)].includes(initial))requestAnimationFrame(()=>jump(initial,false));
}
