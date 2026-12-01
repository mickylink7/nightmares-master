import { rules, searchRules } from './rules-data.mjs';
import { node, priceView } from './prices-panel.mjs';

const dialog=document.getElementById('dm-dialog');
const outlet=document.getElementById('dm-links');
const lastKey='nightmares-050-dm-rule:'+location.pathname.replace(/index[.]html$/,'');
const byId=id=>rules.find(rule=>rule.id===id);
const history=[];
let cursor=-1;
try {
    const saved=localStorage.getItem(lastKey);
    if(byId(saved)){history.push(saved);cursor=0;}
} catch {}
let opener;

function button(label,callback) {
    const el=node('button',label);
    el.type='button';
    el.onclick=callback;
    return el;
}
function tableMarkup(table) {
    const body=node('tbody');
    const head=node('tr');
    for(const text of table.columns) {
        const heading=node('th',text);
        heading.scope='col';
        head.append(heading);
    }
    for(const row of table.rows) {
        const tr=node('tr');
        for(const value of row)tr.append(node('td',value));
        body.append(tr);
    }
    const header=node('thead');
    header.append(head);
    const markup=node('table');
    markup.append(node('caption',table.title),header,body);
    const wrap=node('div',undefined,'dm-table-wrap');
    wrap.append(markup);
    return wrap;
}

const search=Object.assign(node('input'),{type:'search',placeholder:'Cerca una regola…'});
search.setAttribute('aria-label','Cerca una regola');
const filter=node('select');
filter.setAttribute('aria-label','Categoria delle regole');
filter.append(new Option('Tutte le categorie',''),...[...new Set(rules.map(rule=>rule.category))].map(category=>new Option(category,category)));
const results=node('nav',undefined,'dm-results');
results.setAttribute('aria-label','Regole disponibili');
const answer=node('article',undefined,'dm-answer');
const back=button('← Indietro',()=>{if(cursor>0){--cursor;renderRule();}});
const tools=node('div',undefined,'dm-tools');
tools.append(search,filter,back);
const columns=node('div',undefined,'dm-columns');
columns.append(results,answer);
outlet.append(tools,columns);

function selectRule(id) {
    if(history[cursor]!==id){
        history.splice(cursor+1,history.length,id);
        cursor=history.length-1;
    }
    renderRule();
}
function renderResults(){
    const matches=searchRules(search.value,filter.value);
    results.replaceChildren(...matches.map(rule=>{
        const el=button(rule.title,()=>selectRule(rule.id));
        if(history[cursor]===rule.id)el.setAttribute('aria-current','true');
        return el;
    }));
    if(!matches.length)results.append(node('p','Nessuna regola corrispondente.','muted'));
}
function renderRule() {
    const rule=byId(history[cursor]);
    if(!rule)return;
    try{localStorage.setItem(lastKey,rule.id);}catch{}
    back.disabled=cursor<1;
    renderResults();
    answer.replaceChildren(node('h3',rule.title),node('p',rule.answer,'dm-essential'));
    for(const [label,text] of [['Riferimento rapido',rule.quick],['Casi particolari',rule.cases],['Regola estesa',rule.extended]]) {
        if(text)answer.append(node('h4',label),node('p',text));
    }
    for(const table of rule.tables??[])answer.append(tableMarkup(table));
    const [label,url]=Array.isArray(rule.source)?rule.source:[rule.source];
    const citation=node(url?'a':'p',label,'dm-source');
    if(url)Object.assign(citation,{href:url,target:'_blank',rel:'noopener noreferrer'});
    answer.append(citation);
    const related=node('div',undefined,'world-filter');
    related.append(...(rule.related??[]).map(id=>button(byId(id).title,()=>selectRule(id))));
    if(related.childElementCount)answer.append(node('h4','Regole collegate'),related);
    if(rule.module==='prices') {
        const catalog=node('details');
        const target=node('div');
        catalog.append(node('summary','Catalogo prezzi SRD 3.5'),target);
        priceView(target);
        answer.append(catalog);
    }
    if(rule.module) {
        const go=button(rule.module==='prices'?'Apri prezzi di campagna':'Apri registro Pressione',()=>{
            dialog.close();
            document.dispatchEvent(new CustomEvent('dm-open-module',{detail:rule.module}));
        });
        go.hidden=document.getElementById('workspace').hidden;
        answer.append(go);
    }
    answer.scrollTop=0;
}

search.oninput=renderResults;
filter.onchange=renderResults;
document.getElementById('close-dialog').onclick=()=>dialog.close();
dialog.addEventListener('close',()=>{opener?.focus({preventScroll:true});});
document.addEventListener('click',event=>{
    const trigger=event.target.closest('button[data-open="dm"]');
    if(!trigger||dialog.open)return;
    opener=trigger;
    if(cursor<0)selectRule('actions');
    else renderRule();
    dialog.showModal();
    search.focus({preventScroll:true});
});
