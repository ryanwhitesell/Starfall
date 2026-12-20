// Native select popups don't expose hover reliably. Keep the original select
// as the source of options and commit through the same input handler.
let activeShipPicker = null;

function wireShipPickers(root) {
  for (const select of root.querySelectorAll('.slider select[data-key]')) {
    const label = select.closest('label');
    const title = label.querySelector('span').textContent;
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'shipChoice';
    trigger.dataset.picker = select.dataset.key;
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    const sync = () => {
      trigger.textContent = select.selectedOptions[0]?.textContent || 'Choose';
      trigger.setAttribute('aria-label', title + ', ' + trigger.textContent);
    };
    sync();
    select.hidden = true;
    const row = document.createElement('div');
    row.className = 'slider';
    label.replaceWith(row);
    row.append(...label.childNodes,trigger);
    trigger.onclick = () => {
      if (activeShipPicker?.trigger === trigger) return activeShipPicker.close();
      openShipPicker(select,trigger,title,sync);
    };
    trigger.onkeydown = e => {
      if (['ArrowUp','ArrowDown'].includes(e.key)) {
        e.preventDefault();
        openShipPicker(select,trigger,title,sync);
      }
    };
  }
}

function openShipPicker(select,trigger,title,sync) {
  activeShipPicker?.close();
  const key = select.dataset.key;
  const popup = document.createElement('div');
  popup.id = 'shipChoices';
  popup.className = 'panel';
  popup.setAttribute('role','listbox');
  popup.setAttribute('aria-label',title);
  popup.tabIndex = -1;
  const events = new AbortController();
  let pending = 0, index = Math.max(0,select.selectedIndex);
  const weapon = key.startsWith('g.');
  const weapons = customContent().weapons;
  const clear = () => {
    cancelAnimationFrame(pending);
    G.shipHover = null;
  };
  function close() {
    clear();
    events.abort();
    popup.remove();
    trigger.setAttribute('aria-expanded','false');
    trigger.removeAttribute('aria-controls');
    activeShipPicker = null;
  }
  function highlight(i, scroll = false) {
    const entry = popup.children[i];
    if (!entry) return;
    popup.children[index]?.classList.remove('highlight');
    index = i;
    entry.classList.add('highlight');
    popup.setAttribute('aria-activedescendant',entry.id);
    if (scroll) entry.scrollIntoView({block:'nearest'});
    cancelAnimationFrame(pending);
    if (weapon || i === select.selectedIndex) return clear();
    pending = requestAnimationFrame(() => {
      const value = select.options[i].value;
      const spec = {...shipSpec,design:{...shipSpec.design}};
      if (key.startsWith('d.')) spec.design[key.slice(2)] = value;
      else spec[key] = value;
      const ship = makeShip(spec,weapons);
      const faction = DATA.factions[ship.faction];
      const color = PLAYER_COLORS[faction.color];
      const mesh = 's_hover';
      addShipMesh(mesh,customModel(ship.design,ship.radius),ship.radius);
      G.shipHover = {mesh,hull:PAINTS[ship.design.paint][1] || faction.hull,
        accent:color.accent,engine:color.engine,mark:color.engine,css:color.css};
    });
  }
  function choose(i) {
    close();
    trigger.focus({preventScroll:true});
    if (select.selectedIndex === i) return;
    select.selectedIndex = i;
    sync();
    select.dispatchEvent(new Event('input',{bubbles:true}));
  }
  for (const option of select.options) {
    const item = document.createElement('div');
    item.id = 'shipChoice' + option.index;
    item.dataset.value = option.value;
    item.setAttribute('role','option');
    item.setAttribute('aria-selected',String(option.selected));
    item.textContent = option.textContent;
    if (key === 'd.paint') {
      const rgb = PAINTS[option.value][1] || DATA.factions[shipSpec.faction].hull;
      item.style.setProperty('--swatch','rgb('+rgb.map(c=>Math.round(Math.sqrt(c)*255)).join(',')+')');
      item.className = 'paintChoice';
    }
    if (weapon) {
      const spec = {...shipSpec,guns:[...shipSpec.guns]};
      spec.guns[Number(key.slice(2))] = option.value;
      const {cost} = makeShip(spec,weapons);
      const price = document.createElement('small');
      price.textContent = 'Ship cost · '+cost.alloy+' Alloy · '+cost.flux+' Flux';
      item.append(price);
    }
    item.onpointerenter = e => { if (e.pointerType !== 'touch') highlight(option.index); };
    item.onclick = () => choose(option.index);
    popup.append(item);
  }
  activeShipPicker = {trigger,close};
  trigger.setAttribute('aria-expanded','true');
  trigger.setAttribute('aria-controls',popup.id);
  const box = trigger.getBoundingClientRect();
  const above = box.top > innerHeight-box.bottom && innerHeight-box.bottom < 240;
  popup.style[above?'bottom':'top'] = (above ? innerHeight-box.top : box.bottom)+3+'px';
  popup.style.maxHeight = Math.min(300,(above?box.top:innerHeight-box.bottom)-12)+'px';
  popup.style.width = Math.min(innerWidth-16,Math.max(box.width,weapon?280:190))+'px';
  popup.style.left = Math.min(box.left,innerWidth-parseFloat(popup.style.width)-8)+'px';
  document.body.append(popup);
  popup.focus({preventScroll:true});
  highlight(index,true);
  popup.onpointerleave = clear;
  popup.onkeydown = e => {
    if (e.key==='Tab') { close(); trigger.focus({preventScroll:true}); return; }
    if (e.key==='Escape') { close(); trigger.focus({preventScroll:true}); }
    else if (e.key==='Enter' || e.key===' ') choose(index);
    else if (e.key==='ArrowDown') highlight(Math.min(index+1,select.options.length-1),true);
    else if (e.key==='ArrowUp') highlight(Math.max(index-1,0),true);
    else if (e.key==='Home') highlight(0,true);
    else if (e.key==='End') highlight(select.options.length-1,true);
    else return;
    e.preventDefault();
  };
  const options = {signal:events.signal};
  document.addEventListener('pointerdown', e => {
    if (!popup.contains(e.target) && !trigger.contains(e.target)) close();
  },{...options,capture:true});
  trigger.closest('.box').addEventListener('scroll',()=>{
    if (Math.abs(trigger.getBoundingClientRect().top-box.top)>1) close();
  },options);
  window.addEventListener('resize',close,options);
  window.addEventListener('blur',close,options);
}
