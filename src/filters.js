function plainText(el){
  var copy=el.cloneNode(true);
  copy.querySelectorAll('rt, rp').forEach(function(node){ node.remove(); });
  return copy.textContent.replace(/[\u200b\u2060]/g,'').replace(/\s+/g,' ').trim();
 }
 function choiceOf(root){
  var input=root.querySelector('input:checked');
  return {value:input.value,label:plainText(input.closest('label'))};
 }
 function apply(listSel, filterId, countId, emptyId){
  var picked=choiceOf(document.getElementById(filterId)), n=0, plans=0;
  document.querySelectorAll(listSel).forEach(function(li){
   var show=picked.value==='all'||li.dataset.type===picked.value;
   li.hidden=!show; if(show){n++; if(li.classList.contains('plan')) plans++}
  });
  document.querySelectorAll('.year').forEach(function(y){
   y.hidden=!y.querySelector('li:not([hidden])');
  });
  document.getElementById(countId).textContent=picked.label+'：'+n+'件を表示しています'+(plans?'（うち予定'+plans+'件）':'');
  document.getElementById(emptyId).hidden=n!==0;
 }
 function refreshFilters(){
  apply('#timeline li, #upcoming li','tl-filters','count-text','tl-empty');
 }
 document.getElementById('tl-filters').addEventListener('change',refreshFilters);
