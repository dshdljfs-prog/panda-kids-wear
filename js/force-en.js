window.PKW_FORCE_LANG="en";
(function(){
  // نسخة /en: الصور بتتحمّل من الجذر، ومراقب بيصلّح أي مسار assets/ نسبي بيتولّد بالجافاسكربت
  function fix(n){ if(n.nodeType!==1) return; var l=n.matches&&n.matches("img[src^='assets/']")?[n]:[]; if(n.querySelectorAll) l=l.concat([].slice.call(n.querySelectorAll("img[src^='assets/']"))); l.forEach(function(i){ i.setAttribute("src","../"+i.getAttribute("src")); }); }
  new MutationObserver(function(ms){ ms.forEach(function(m){ m.addedNodes.forEach(fix); if(m.type==="attributes") fix(m.target); }); }).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:["src"]});
})();
