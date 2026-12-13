const find = selector => document.querySelector(selector);
const payload = find('#payload');
const bytes = text => Uint8Array.from(atob(text),c=>c.charCodeAt(0));
let media = async path => path;

if (payload) {
  const {salt,iterations,base,html} = JSON.parse(payload.textContent);
  const storageKey = base+'-'+salt;
  const form = find('#unlock');
  const error = find('[role=alert]');
  const decrypt = (key,data) => crypto.subtle.decrypt(
    {name:'AES-GCM',iv:data.slice(0,12)},key,data.slice(12)
  );
  async function unlock(raw) {
    const key = await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
    const body = new TextDecoder().decode(await decrypt(key,bytes(html)));
    media = async path => {
      // Encrypted files from another deployment cannot be opened with this key.
      const url = base+path+'.bin?v='+encodeURIComponent(salt);
      async function load(source) {
        const response = await fetch(source);
        if (!response.ok) throw Error('Missing media');
        const data = await decrypt(key,new Uint8Array(await response.arrayBuffer()));
        return URL.createObjectURL(new Blob([data],{type:path.endsWith('.mp4')?'video/mp4':'image/jpeg'}));
      }
      return load(url).catch(()=>load(url+'&retry='+Date.now()));
    };
    sessionStorage.setItem(storageKey,btoa(String.fromCharCode(...raw)));
    // Keep media requests local to the encrypted preview until decrypted.
    document.body.innerHTML = body.replaceAll('src="/media/', 'data-src="/media/').replaceAll('poster="/media/', 'data-poster="/media/');
    document.title = find('h1').textContent+' | Grace Lodi';
    find('#lock').onclick = () => { sessionStorage.removeItem(storageKey); location.reload(); };
    window.addEventListener('pageshow',e=>{
      if(e.persisted && !sessionStorage.getItem(storageKey)) location.reload();
    });
    for(const img of document.querySelectorAll('[data-src]')) {
      media(img.dataset.src).then(url=>img.src=url).catch(()=>{
        img.dispatchEvent(new Event('error'));
      });
    }
    initialize();
    if(location.hash) requestAnimationFrame(()=>document.getElementById(location.hash.slice(1))?.scrollIntoView());
  }
  form.onsubmit = async event=>{
    event.preventDefault();
    error.textContent = 'Opening…';
    try {
      const material = await crypto.subtle.importKey('raw',new TextEncoder().encode(find('input').value),'PBKDF2',false,['deriveBits']);
      const raw = await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:bytes(salt),iterations},material,256);
      await unlock(new Uint8Array(raw));
    } catch {
      error.textContent = 'Could not unlock. Check the password and allow session storage.';
    }
  };
  const saved = sessionStorage.getItem(storageKey);
  if(saved) unlock(bytes(saved)).catch(()=>sessionStorage.removeItem(storageKey));
} else initialize();

function initialize(){
  const events = find('#happening-at-grace');
  if (events) {
    const localDate = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles'});
    function refreshEvents() {
      const today = localDate.format(new Date());
      for (const event of events.querySelectorAll('[data-through]')) {
        if (event.dataset.through < today) event.remove();
      }
      if (!events.querySelector('[data-through]')) {
        events.remove();
        clearInterval(timer);
      }
    }
    const timer = setInterval(refreshEvents,60000);
    refreshEvents();
    window.addEventListener('pageshow',refreshEvents);
  }
  if (find('.gallery')) setupGallery(find('.gallery'));
  const viewer = find('#clipping-viewer');
  if (viewer) {
    const pane = viewer.querySelector('.print-view');
    const zoom = viewer.querySelector('.zoom-print');
    function magnify(enabled) {
      pane.classList.toggle('magnified',enabled);
      zoom.textContent = enabled ? 'Fit width' : 'Zoom in';
      pane.scrollLeft = 0;
    }
    zoom.onclick = () => magnify(!pane.classList.contains('magnified'));
    viewer.querySelector('[autofocus]').onclick = () => viewer.close();
    viewer.onclick = event => {
      if (event.target !== viewer) return;
      const {left,right,top,bottom} = viewer.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) viewer.close();
    };
    const triggers = [...document.querySelectorAll('.clipping button')];
    const [previous,next] = viewer.querySelectorAll('.print-controls button');
    let current = 0;
    let start;
    function show(index) {
      start = null;
      current = (index + triggers.length) % triggers.length;
      const trigger = triggers[current];
      const source = trigger.querySelector('img');
      const link = trigger.closest('figure').querySelector('a');
      const image = source.cloneNode();
      image.loading = 'eager';
      if (!image.hasAttribute('src')) source.addEventListener('load',()=>image.src=source.src,{once:true});
      pane.replaceChildren(image);
      viewer.querySelector('a').href = link.href;
      viewer.querySelector('[role="status"]').textContent = (current+1)+' of '+triggers.length;
      if (!viewer.open) viewer.showModal();
      magnify(false);
      pane.scrollTop = 0;
    }
    triggers.forEach((trigger,index)=>trigger.onclick = () => show(index));
    previous.onclick = () => show(current-1);
    next.onclick = () => show(current+1);
    viewer.onkeydown = event => {
      if (event.altKey || event.ctrlKey || event.metaKey || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      show(current + (event.key==='ArrowLeft' ? -1 : 1));
    };
    pane.onpointerdown = event => {
      start = event.isPrimary && event.pointerType==='touch' && !pane.classList.contains('magnified') ? event : null;
    };
    pane.onpointercancel = () => start = null;
    pane.onpointerup = event => {
      if (!start || event.pointerId!==start.pointerId) return;
      const dx = event.clientX-start.clientX;
      const dy = event.clientY-start.clientY;
      start = null;
      if (Math.abs(dx)>45 && Math.abs(dx)>Math.abs(dy)*1.5) show(current + (dx<0 ? 1 : -1));
    };
  }
  const player = find('#player-title')?.closest('dialog');
  if (player) {
    const frame = player.querySelector('iframe');
    player.querySelector('button').onclick = () => player.close();
    player.onclose = () => frame.removeAttribute('src');
    for (const link of document.querySelectorAll('a[data-id]')) {
      link.onclick = event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        frame.title = link.querySelector('h3')?.textContent || 'Sunday livestream';
        find('#player-title').textContent = frame.title;
        player.querySelector('a').href = link.href;
        const id = link.dataset.id;
        frame.src = 'https://www.youtube-nocookie.com/embed/' + id + (id.includes('?') ? '&' : '?') + 'autoplay=1';
        player.showModal();
      };
    }
  }
  const menu = find('.menu');
  const about = find('.about-menu button');
  const links = find('#about-links');
  function toggleAbout(open) {
    about.setAttribute('aria-expanded',String(open));
    links.hidden = !open;
  }
  function close() {
    toggleAbout(false);
    menu.setAttribute('aria-expanded','false');
  }
  menu.onclick = () => menu.getAttribute('aria-expanded')==='true' ? close() : menu.setAttribute('aria-expanded','true');
  about.onclick = () => toggleAbout(links.hidden);
  document.addEventListener('click',event=>{
    if (!event.target.closest('header') || event.target.closest('nav a')) close();
    else if (!event.target.closest('.about-menu')) toggleAbout(false);
  });
  document.addEventListener('focusin',event=>{
    if (!event.target.closest('header')) close();
    else if (!event.target.closest('.about-menu')) toggleAbout(false);
  });
  document.addEventListener('keydown',event=>{
    if (event.key!=='Escape') return;
    if (!links.hidden) { toggleAbout(false); about.focus(); }
    else if (menu.getAttribute('aria-expanded')==='true') { close(); menu.focus(); }
  });
  if (find('#connect')) setupConnect(find('#connect'));
  const form = find('#request');
  if(form) form.onsubmit = event=>{
    event.preventDefault();
    const message = find('#message').value.trim();
    if(!message) return find('#message').focus();
    const body = [message,find('#name').value.trim()].filter(Boolean).join('\n\n');
    location.href='mailto:prayerline@gracelodi.org?subject=Prayer%20request&body='+encodeURIComponent(body);
  };
  const video = find('video');
  if(video) setupVideo(video);
}

async function setupVideo(video){
  const toggle = find('.toggle');
  const update = () => toggle.setAttribute('aria-label',video.paused?'Play video':'Pause video');
  video.onplay = video.onpause = update;
  if(video.dataset.poster) video.poster = await media(video.dataset.poster);
  video.autoplay = !matchMedia('(prefers-reduced-motion: reduce)').matches && !navigator.connection?.saveData;
  const play = async () => {
    if(!video.src) {
      try { video.src = await media(video.dataset.video); }
      catch { toggle.hidden=true; return; }
    }
    video.play().catch(update);
  };
  toggle.onclick = () => video.paused ? play() : video.pause();
  if(video.autoplay) play();
}

function setupGallery(gallery) {
  const photos = gallery.querySelectorAll('img');
  const controls = gallery.querySelector('.gallery-controls');
  const [rotation, previous, next] = controls.querySelectorAll('button');
  const count = controls.querySelector('span');
  const loaded = () => [...photos].filter(photo=>photo.complete && photo.naturalWidth);
  let current = photos[0];
  let advanced = false;
  let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let visible = false;
  let timer;

  function move(step) {
    const ready = loaded();
    if (!ready.length) return;
    if (step) advanced = true;
    if (!advanced) current = ready[0];
    const index = Math.max(0,ready.indexOf(current));
    current = ready[(index + step + ready.length) % ready.length];
    for (const photo of photos) photo.setAttribute('aria-hidden',photo !== current);
    count.textContent = (ready.indexOf(current) + 1) + ' / ' + ready.length;
  }
  function refresh() {
    const ready = loaded();
    controls.hidden = ready.length < 2;
    if (!ready.length && [...photos].every(photo=>photo.dataset.failed)) {
      const link = document.createElement('a');
      link.href = location.pathname+'?refresh='+Date.now()+'#who-we-are';
      link.textContent = 'Reload photos';
      link.className = 'btn';
      gallery.replaceChildren(link);
      playing = false;
    }
    move(0);
    update();
  }
  for (const photo of photos) {
    photo.addEventListener('load',refresh);
    photo.addEventListener('error',()=>{
      photo.dataset.failed = 'true';
      refresh();
    });
  }
  function update() {
    clearInterval(timer);
    rotation.setAttribute('aria-label',playing ? 'Pause slideshow' : 'Play slideshow');
    count.setAttribute('aria-live',playing ? 'off' : 'polite');
    if (playing && visible && !controls.hidden && !document.hidden) timer = setInterval(()=>move(1),6000);
  }
  function navigate(step) {
    playing = false;
    update();
    move(step);
  }
  previous.onclick = () => navigate(-1);
  next.onclick = () => navigate(1);
  rotation.onclick = () => { playing = !playing; update(); };
  gallery.onkeydown = event => {
    if (event.key === 'ArrowRight') navigate(1);
    if (event.key === 'ArrowLeft') navigate(-1);
  };
  gallery.onfocusin = event => {
    if (event.target.matches(':focus-visible') && !gallery.contains(event.relatedTarget)) {
      playing = false;
      update();
    }
  };
  const track = gallery.querySelector('.photos');
  let start;
  track.onpointerdown = event => {
    if (!event.isPrimary) return;
    start = event.clientX;
    track.setPointerCapture(event.pointerId);
  };
  track.onpointerup = event => {
    if (!event.isPrimary || start == null) return;
    const distance = event.clientX - start;
    start = null;
    if (Math.abs(distance)>45) navigate(distance<0 ? 1 : -1);
  };
  track.onpointercancel = () => { start = null; };
  new IntersectionObserver(([entry])=>{
    visible = entry.intersectionRatio >= 0.4;
    update();
  },{threshold:0.4}).observe(gallery);
  document.addEventListener('visibilitychange',update);
  refresh();
}

function setupConnect(form) {
  const {topic,reply,note,person} = form.elements;
  const initial = new URLSearchParams(location.search).get('topic');
  if ([...topic.options].some(item=>item.value===initial)) topic.value = initial;
  const project = new URLSearchParams(location.search).get('project');
  if (initial==='volunteer' && ['Blessing Bags','Lodi Access Center','Christmas Shoeboxes'].includes(project)) {
    note.value = 'I’d like to help with '+project+'.';
  }
  const selected = () => topic.selectedOptions[0];
  function update() {
    reply.required = topic.value==='news';
    find('#optional').hidden = reply.required;
    note.required = ['prayer','other'].includes(topic.value);
    find('#message-note').textContent = note.required ? '' : '(optional)';
    find('#destination').textContent = 'Email to '+selected().dataset.to;
  }
  topic.onchange = update;
  update();
  form.onsubmit = event=>{
    event.preventDefault();
    if (note.required && !note.value.trim()) return note.focus();
    const subject = selected().textContent;
    const body = [topic.value==='news' ? 'Please add me to the church announcement list.' : subject,
      note.value.trim(),person.value.trim(),reply.value.trim()].filter(Boolean).join('\n\n');
    location.href = 'mailto:'+selected().dataset.to+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body);
  };
  form.querySelector('button').disabled = false;
}
