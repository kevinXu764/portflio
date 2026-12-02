import {zhuozaiProject,renderZhuozaiCase,bindZhuozaiCase} from './cases/zhuozai/case.js';
import {yanshujuProject,renderYanshujuCase,bindYanshujuCase} from './cases/yanshuju/case.js';
import {yunongProject,renderYunongCase,bindYunongCase} from './cases/yunong/case.js';
import {datavizProject,renderDatavizCase,bindDatavizCase} from './cases/dataviz/case.js';
import {gameuiProject,renderGameuiCase,bindGameuiCase} from './cases/gameui/case.js';
import {watchMedia,setupImagePreview} from './media.js';

const cases=[
 {project:zhuozaiProject,render:renderZhuozaiCase,bind:bindZhuozaiCase,id:'zhuozai'},
 {project:yunongProject,render:renderYunongCase,bind:bindYunongCase,id:'yunong'},
 {project:yanshujuProject,render:renderYanshujuCase,bind:bindYanshujuCase,id:'yanshuju'},
 {project:datavizProject,render:renderDatavizCase,bind:bindDatavizCase,id:'dataviz'},
 {project:gameuiProject,render:renderGameuiCase,bind:bindGameuiCase,id:'gameui'}
];
const slug=new URLSearchParams(location.search).get('work');
const index=cases.findIndex(item=>item.project.slug===slug);
const scroller=document.querySelector('.detail-view');
const url=project=>'detail.html?work='+encodeURIComponent(project.slug);
const filter=document.getElementById('reader-lens');
const glass=document.querySelector('.reader-glass');
function sizeLens(){
 const {clientWidth:w,clientHeight:h}=glass;
 for(const node of [filter,filter.querySelector('feImage')]){
   node.setAttribute('width',w);node.setAttribute('height',h);
 }
 filter.querySelector('feDisplacementMap').setAttribute('scale',Math.round(w*.16));
}
sizeLens();
new ResizeObserver(sizeLens).observe(glass);
function requestView(action, project){
 if(window.parent!==window){
   window.parent.postMessage({channel:'portfolio-reader',action,slug:project.slug},'*');
 }else{
   location.href=action==='return'?'index.html#disk-'+project.slug:url(project);
 }
}
if(index<0){
 document.querySelector('#not-found').hidden=false;
 document.title='作品暂未提供 · Design Showcase';
}else{
 const item=cases[index],project=item.project;
 const back='index.html#disk-'+project.slug;
 document.querySelectorAll('a[href="index.html#works"]').forEach(a=>{a.href=back;a.target='_top'});
 const host=document.querySelector('#case-content');
 host.id=item.id+'-case';
 document.title=project.title+' · Design Showcase';
 document.querySelector('meta[name="description"]').content=project.description;
 document.querySelector('#detail-name').textContent=project.title;
 document.querySelector('#detail-count').textContent=String(index+1).padStart(2,'0')+' / '+String(cases.length).padStart(2,'0');
 document.querySelector('#project').hidden=false;
 scroller.classList.add('is-'+item.id);
 host.innerHTML=item.render();
 watchMedia(host);
 setupImagePreview(host);
 item.bind(host);
 const previous=cases[(index+cases.length-1)%cases.length].project;
 const next=cases[(index+1)%cases.length].project;
 for(const [id,data] of [['previous-project',previous],['next-project',next]]){
  const link=document.getElementById(id);link.target='_top';link.href=url(data);link.querySelector('strong').textContent=data.title;
 }
 document.addEventListener('click',event=>{
  const a=event.target.closest('a');
  if(!a || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)return;
  if(a.getAttribute('href')===back){
    event.preventDefault();requestView('return',project);
  }else if(a.id==='previous-project' || a.id==='next-project'){
    event.preventDefault();requestView('open',a.id==='next-project'?next:previous);
  }
 });
 host.addEventListener('click',event=>{
  const nextButton=event.target.closest('[data-case-next]');
  if(nextButton){requestView('open',next);return;}
  const jump=event.target.closest('[data-case-jump]');
  if(!jump)return;
  const target=host.querySelector('#'+jump.dataset.caseJump);
  if(!target)return;
  const top=jump.dataset.caseJump==='zz-top'?0:scroller.scrollTop+target.getBoundingClientRect().top-scroller.getBoundingClientRect().top-document.querySelector('.detail-toolbar').offsetHeight-host.querySelector('.zz-toc').offsetHeight-12;
  scroller.scrollTo({top,behavior:'instant'});
 });
 const toolbar=document.querySelector('.detail-toolbar');
 const syncToolbar=()=>scroller.style.setProperty('--detail-toolbar-height',toolbar.offsetHeight+'px');
 new ResizeObserver(syncToolbar).observe(toolbar);syncToolbar();
}
