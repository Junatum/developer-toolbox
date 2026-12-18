(()=>{
 const root=document.documentElement,media=matchMedia('(prefers-color-scheme: dark)');
 const apply=mode=>{
  root.dataset.theme=mode;
  document.dispatchEvent(new Event('dt-theme-changed'));
 };
 const followSystem=()=>apply(media.matches?'dark':'light');
 // Old three-state preferences must not override the system on startup.
 try{localStorage.removeItem('dt.theme');}catch{}
 followSystem();
 media.addEventListener('change',followSystem);
 document.addEventListener('dt-theme',()=>apply(root.dataset.theme==='dark'?'light':'dark'));
})();
