"use strict";

/* Theo yêu cầu ngày 03/12/2026: chỉ dùng giao diện Giáng sinh hết tháng 12/2026.
 * Sau mùa lễ, người dùng sẽ yêu cầu khôi phục giao diện cũ; không tự đổi logic nghiệp vụ.
 * Trang trí độc lập: không đọc appData, không gọi API, không thay đổi kích thước menu.
 * Đổi ENABLED thành false để tắt mùa lễ, hoặc gỡ CSS/JS tương ứng trong index.html.
 * Có thể tắt/bật ngay bằng GvcnChristmas.setEnabled(false/true). */
(() => {
  const ENABLED=true;
  if(!document.querySelectorAll||!window.matchMedia||window.GvcnChristmas)return;
  const entries=[];
  let enabled=false,frame=0,resizeObserver,mutationObserver;
  const tree=`<svg class="xmas-tree" viewBox="0 0 140 165" aria-hidden="true" focusable="false" hidden>
    <ellipse class="xmas-tree-snow" cx="70" cy="155" rx="48" ry="7"/>
    <path fill="#896348" d="M65 132h10v20H65z"/>
    <path fill="#1b634e" d="M70 65 17 140Q70 153 123 140Z"/>
    <path fill="#237b5b" d="M70 42 28 112Q70 125 112 112Z"/>
    <path fill="#2b8864" d="M70 20 40 82Q70 94 100 82Z"/>
    <path class="xmas-tree-snow" d="m70 20-9 19q8-3 12 1l6-1Zm-30 62 5-10q10 10 25 9t25-9l5 10q-28 12-60 0Zm-12 30 6-9q34 14 72 0l6 9q-42 14-84 0Zm-11 28 6-9q49 15 94 0l6 9q-53 14-106 0Z"/>
    <path fill="none" stroke="#dfbd6c" stroke-width="1.1" opacity=".5" d="M56 65q18 12 32 5M43 99q28 16 56 3M32 131q39 13 76-2"/>
    <g><circle class="xmas-tree-light" cx="58" cy="66" r="2.2"/><circle class="xmas-tree-light" cx="84" cy="71" r="2"/><circle class="xmas-tree-light" cx="46" cy="100" r="2.1"/><circle class="xmas-tree-light" cx="75" cy="106" r="2.2"/><circle class="xmas-tree-light" cx="96" cy="102" r="2"/><circle class="xmas-tree-light" cx="36" cy="132" r="2.2"/><circle class="xmas-tree-light" cx="67" cy="138" r="2"/><circle class="xmas-tree-light" cx="104" cy="131" r="2.1"/></g>
    <path class="xmas-tree-star" d="m70 2 3.1 6.4 7.1 1-5.1 5 1.2 7-6.3-3.3-6.3 3.3 1.2-7-5.1-5 7.1-1Z"/>
  </svg>`;

  function update(){
    frame=0;
    for(const {host,layer,nav,footer,tree:treeNode}of entries){
      const rect=host.getBoundingClientRect(),active=rect.width>0&&rect.height>0&&!document.hidden&&document.body.classList.contains('auth-ready')&&(host.id!=='mobileNav'||host.open);
      layer.dataset.paused=String(!active);
      if(!active){treeNode.setAttribute('hidden','');continue;}
      layer.style.setProperty('--xmas-distance',Math.ceil(rect.height+12)+'px');
      // Cây chỉ dùng khoảng trống có sẵn, tuyệt đối không đẩy menu hoặc tài khoản.
      const footerTop=footer.getBoundingClientRect().top;
      const navBottom=Math.max(nav.getBoundingClientRect().top,...[...nav.children].map(node=>node.getBoundingClientRect().bottom));
      const space=footerTop-navBottom-20;
      const hideTree=space<90||rect.width<120||nav.scrollHeight>nav.clientHeight+2;
      treeNode.toggleAttribute('hidden',hideTree);
      if(!hideTree){
        layer.style.setProperty('--xmas-tree-height',Math.min(140,space)+'px');
        layer.style.setProperty('--xmas-tree-bottom',Math.max(0,rect.bottom-footerTop+8)+'px');
      }
    }
  }
  function queueUpdate(){if(enabled&&!frame)frame=requestAnimationFrame(update);}
  function setEnabled(value){
    if(enabled===!!value)return;
    enabled=!!value;
    if(!enabled){
      resizeObserver?.disconnect();mutationObserver?.disconnect();
      window.removeEventListener('resize',queueUpdate);document.removeEventListener('visibilitychange',queueUpdate);
      if(frame)cancelAnimationFrame(frame);frame=0;
      for(const {layer}of entries)layer.remove();entries.length=0;return;
    }
    for(const host of document.querySelectorAll('.sidebar,#mobileNav')){
      const nav=host.querySelector('nav'),footer=host.querySelector('.account-footer');
      if(!nav||!footer)continue;
      const layer=document.createElement('div');layer.className='xmas-decoration';layer.setAttribute('aria-hidden','true');layer.dataset.paused='true';
      layer.innerHTML=`<svg class="xmas-snow-edge" viewBox="0 0 300 18" preserveAspectRatio="none" focusable="false"><path d="M0 0h300v5q-13 4-25 0t-24 1q-3 12-6 0-16 5-31 0t-34 0q-4 8-7 0-17 4-33 0t-29 1q-3 10-6 0-22 4-40-1t-32 0Q12 9 0 5Z"/></svg><div class="xmas-snowfall"></div>${tree}<div class="xmas-ground"></div>`;
      const snowfall=layer.querySelector('.xmas-snowfall');
      for(let i=0;i<18;i++){
        const flake=document.createElement('i');flake.className='xmas-snowflake';
        flake.style.cssText=`--xmas-left:${4+Math.random()*92}%;--xmas-size:${2+Math.random()*3}px;--xmas-duration:${16+Math.random()*14}s;--xmas-delay:${-Math.random()*30}s;--xmas-drift:${Math.round(Math.random()*24-12)}px`;
        snowfall.append(flake);
      }
      host.append(layer);entries.push({host,layer,nav,footer,tree:layer.querySelector('.xmas-tree')});
    }
    if(typeof ResizeObserver==='function'){
      resizeObserver=new ResizeObserver(queueUpdate);
      for(const {host,nav,footer}of entries)for(const node of [host,nav,footer])resizeObserver.observe(node);
    }
    mutationObserver=new MutationObserver(queueUpdate);
    for(const {host,nav}of entries){mutationObserver.observe(nav,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});if(host.id==='mobileNav')mutationObserver.observe(host,{attributes:true,attributeFilter:['open']});}
    mutationObserver.observe(document.body,{attributes:true,attributeFilter:['class']});
    window.addEventListener('resize',queueUpdate);document.addEventListener('visibilitychange',queueUpdate);queueUpdate();
  }
  window.GvcnChristmas={setEnabled};setEnabled(ENABLED);
})();
