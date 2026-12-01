import { PRESSURE_PATH, PRICES_PATH, currentLabel, normalizeMarket, normalizePressure, pressureCommand,
    PREVIEW_PLACE } from './world-domain.mjs';
import { loadWorldBackup, makeWorldBackup, worldStore } from './world-store.mjs';
import { node, control, field, input, select, actionForm, panel, priceView } from './prices-panel.mjs';

const entries=Object.entries;
const amount=inputEl=>inputEl.valueAsNumber;

function download(data,name) {
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    const a=Object.assign(node('a'),{href:url,download:name});
    a.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
}

export function createWorld({realm,canWrite,isSession}) {
    let pressure=normalizePressure(), market=normalizeMarket(), rev=0, marketRev=0, selected='';
    let pressureStore, marketStore, active=false, busy=false, feedback='', cleanups=[];
    let priceState={};
    const project=data=>currentLabel(data)?{place:{label:currentLabel(data)}}:{};

    function message(text){
        feedback=text;
        for(const box of document.querySelectorAll('[data-world-feedback]'))box.textContent=text;
    }
    function indicator(){
        const here=pressure.places[pressure.current];
        const fields={
            location:here?.label??'Non impostata',
            locationDetail:here?'Località corrente':'Seleziona la località della campagna.',
            pressure:here?(here.pressure===null?'Crollata':here.pressure+' / 100'):'Non disponibile',
            pressureInfo:here?.pressure>100?'Valore oltre il riferimento di 100.':'',
            circles:here?String(Object.keys(here.circles).length):'Non disponibili',
            circlesInfo:here?'Consulta il registro per capacità e carichi.':'',
        };
        for(const [key,value] of entries(fields)){
            const output=document.querySelector('[data-field="'+key+'"]');
            if(output)output.textContent=value;
        }
        const track=document.getElementById('pressure-track');
        if(track){
            track.hidden=here?.pressure==null;
            track.firstElementChild.style.width=Math.min(100,here?.pressure??0)+'%';
        }
    }
    function addContext(target){
        if(!target)return;
        const choose=select([['','Seleziona località'],...entries(pressure.places).map(([id,p])=>[id,p.label])],pressure.current);
        choose.required=true;
        const block=panel('Località della campagna',actionForm([field('Località corrente',choose)],
            'Conferma località',()=>change('current',choose.value),!canWrite()||Object.keys(pressure.places).length===0));
        target.replaceChildren(block);
    }
    function render(){
        indicator();
        addContext(document.getElementById('world-session'));
        const pp=document.getElementById('world-pressure');
        const mp=document.getElementById('world-market');
        if(pp&&!(pp.contains(document.activeElement)&&document.activeElement.matches('input,textarea,select')))pressurePage(pp);
        if(mp&&!(mp.contains(document.activeElement)&&document.activeElement.matches('input,textarea,select')))marketPage(mp);
        const restore=document.getElementById('world-backup');
        if(restore)restore.replaceChildren(panel('Backup dei registri 0.5.0',backup('pressure'),backup('market')));
    }
    function status(){
        const p=node('p',feedback,'work-notice');
        p.dataset.worldFeedback='';
        p.role='status';
        return p;
    }
    async function write(type,mutate){
        const store=type==='pressure'?pressureStore:marketStore;
        if(!active||!store||!canWrite()||busy)return;
        busy=true;
        try{
            const next=await store.write(type==='pressure'?rev:marketRev,mutate);
            if(type==='pressure'){pressure=next.data;rev=next.revision;}
            else {market=next.data;marketRev=next.revision;}
            message('Salvataggio confermato.');
        }catch(error){message(error.message||'Salvataggio non confermato.');}
        finally{busy=false;render();}
    }
    function change(kind,placeId,params={}){
        const op={kind,placeId,id:crypto.randomUUID(),at:Date.now(),...params};
        return write('pressure',state=>pressureCommand(state,op));
    }
    function backup(type){
        const snapshot=()=>type==='pressure'?pressure:market;
        const normalizer=type==='pressure'?normalizePressure:normalizeMarket;
        const box=node('details');
        box.append(node('summary',type==='pressure'?'Pressione Locale e Cerchi':'Prezzi di campagna'));
        box.append(control('Esporta backup',async()=>{
            try {download(await makeWorldBackup(snapshot(),type,realm),'nightmares-050-'+type+'.json');}
            catch{message('Esportazione non riuscita.');}
        },!active));
        const file=input('file','',{accept:'.json'});
        box.append(actionForm([field('Backup JSON',file)],'Ripristina backup',async()=>{
            try{
                const data=await loadWorldBackup(file.files[0],type,realm,normalizer);
                if(isSession())throw Error('Concludi la lobby o sessione prima del ripristino.');
                if(confirm('Ripristinare il registro selezionato? Esporta prima lo stato attuale.'))
                    await write(type,()=>data);
            }catch(error){message(error.message);}
        },!canWrite()||isSession()),status());
        return box;
    }
    function pressurePage(target){
        const choice=select([['','Seleziona località'],...entries(pressure.places).map(([id,p])=>[id,p.label])],selected||pressure.current);
        choice.onchange=()=>{selected=choice.value;pressurePage(target);};
        const item=pressure.places[choice.value];
        const locked=!canWrite();
        const label=input('text','',{required:true,maxLength:100});
        const addition=node('details');
        addition.append(node('summary','Registra un nuovo luogo'),
            actionForm([field('Nome nuovo luogo',label)],'Aggiungi luogo',()=>{
                selected=crypto.randomUUID();
                return change('add',selected,{label:label.value});
            },locked));
        const header=panel('Pressione Locale',field('Località',choice),addition,status());
        target.replaceChildren(header);
        if(!Object.keys(pressure.places).length){
            const file=input('file','',{accept:'.json'});
            header.append(actionForm([field('Seed privato del registro',file)],'Importa seed',async()=>{
                try {
                    const source=file.files[0];
                    if(!source || source.size>100000)throw Error('Scegli un seed JSON valido.');
                    const seed=JSON.parse(await source.text());
                    if(seed.kind!=='nightmares-pressure-seed'||seed.version!==1)throw Error('Formato seed incompatibile.');
                    const state=normalizePressure(seed.data);
                    const first=Object.keys(state.places)[0];
                    if(!first || Object.values(state.places).some(p=>(p.pressure!==0&&p.pressure!==null)||
                        Object.values(p.circles).some(c=>c.load!==0||c.failed)))throw Error('Il seed contiene carichi non iniziali.');
                    if(confirm('Importare le località nel registro vuoto?')){
                        selected=state.current || first;
                        await change('seed',first,{state});
                    }
                }catch(error){message(error.message);}
            },locked));
        }
        if(!item){header.append(node('p','Seleziona o registra una località.','muted'));return;}
        const local=panel(item.label,node('p',item.pressure===null?'Pressione crollata':item.pressure+' / 100','world-pressure-value'));
        const meter=node('meter',undefined,'world-meter');
        meter.min=0;meter.max=100;meter.value=Math.min(100,item.pressure??0);meter.hidden=item.pressure===null;
        meter.setAttribute('aria-label','Pressione Locale su 100');
        local.append(meter,control('Imposta come località corrente',()=>change('current',choice.value),locked||choice.value===pressure.current));
        const manual=input('number',item.pressure??'',{min:0,step:1,required:true});
        const note=input('text',item.note,{maxLength:500});
        const manualPanel=node('details');
        manualPanel.append(node('summary','Modifiche manuali'),
            actionForm([field('Pressione Locale',manual)],'Salva Pressione',()=>change('pressure',choice.value,{amount:amount(manual)}),locked),
            actionForm([field('Annotazioni riservate',note)],'Salva nota',()=>change('note',choice.value,{note:note.value}),locked));
        local.append(manualPanel);
        const circles=node('div',undefined,'world-circles');
        let index=0;
        for(const [id,value] of entries(item.circles)){
            index++;
            const load=input('number',value.load,{min:0,max:value.capacity,step:1,required:true});
            const display=node('div',undefined,'world-ring');
            display.append(node('strong',value.load),node('small','/ '+value.capacity));
            const section=panel('Cerchio '+index,display,node('p',value.failed?'Ceduto': value.load===value.capacity?'Saturo':'Attivo'),
                node('small','Capacità residua '+(value.capacity-value.load)),
                ...(value.compromised?[node('small','Compromesso')]:[]));
            const actions=node('details');
            actions.append(node('summary','Gestisci Cerchio'),actionForm([field('Carico confinato',load)],
                'Aggiorna Carico',()=>change('load',choice.value,{circleId:id,amount:amount(load)}),locked||value.failed),
                control(value.failed?'Ripristina Cerchio':'Conferma cedimento',()=>{
                    if(confirm(value.failed?'Ripristinare il Cerchio?':'Confermare il cedimento e riversare il Carico confinato?'))
                        void change(value.failed?'restore':'fail',choice.value,{circleId:id});
                },locked));
            section.classList.add('world-circle');section.append(actions);circles.append(section);
        }
        local.append(circles,node('p','La saturazione non comporta automaticamente il cedimento.','muted'));
        const capacity=input('number','',{min:1,step:1,required:true});
        manualPanel.append(actionForm([field('Capacità massima nuovo Cerchio',capacity)],'Aggiungi Cerchio',
            ()=>change('circle',choice.value,{circleId:crypto.randomUUID(),amount:amount(capacity)}),locked));
        const slot=input('number','',{min:0,step:1,required:true});
        const circle=select([['','Fuori Cerchio'],...entries(item.circles).map(([id,value],n)=>[id,value.failed?'':'Cerchio '+(n+1)])
            .filter(([,label])=>label)],'');
        const cast=actionForm([field('Livello slot',slot),field('Destinazione',circle)],'Registra esercizio magico',
            ()=>change('cast',choice.value,{circleId:circle.value,amount:amount(slot)}),locked);
        const history=node('details');
        history.append(node('summary','Storico del luogo'),...Object.values(pressure.history).filter(event=>event.place===choice.value)
            .sort((a,b)=>b.at-a.at).slice(0,60).map(event=>node('p',new Date(event.at).toLocaleString('it-IT')+
                ' · '+({current:'Località corrente',cast:'Esercizio magico',fail:'Cedimento',restore:'Ripristino',load:'Carico',
                    pressure:'Pressione',seed:'Importazione iniziale',circle:'Nuovo Cerchio',add:'Nuovo luogo',note:'Nota'}[event.kind]||event.kind)+
                ' · Ambiente '+event.ambient+' · Confinato '+event.confined)));
        target.append(local,panel('Esercizio magico',cast,history));
    }
    function marketPage(target){
        priceView(target,{view:priceState,records:market.entries,save:canWrite()?((id,value)=>write('market',data=>({
            entries:{...data.entries,[id]:value}
        }))):null,status:status()});
    }
    function connect(cloud){
        for(const stop of cleanups)stop();
        cleanups=[];
        active=Boolean(cloud)||realm==='preview';
        pressure=normalizePressure();market=normalizeMarket();rev=marketRev=0;selected='';priceState={};
        if(!active){render();return;}
        pressureStore=worldStore(PRESSURE_PATH,normalizePressure,project,cloud,PREVIEW_PLACE);
        marketStore=worldStore(PRICES_PATH,normalizeMarket,()=>({}),cloud);
        const pressureHandle=pressureStore.watch(next=>{pressure=next.data;rev=next.revision;render();},()=>message('Registro Pressione non disponibile.'));
        const marketHandle=marketStore.watch(next=>{market=next.data;marketRev=next.revision;render();},()=>message('Prezzi di campagna non disponibili.'));
        cleanups.push(pressureHandle,marketHandle);
    }
    return {connect,render};
}
