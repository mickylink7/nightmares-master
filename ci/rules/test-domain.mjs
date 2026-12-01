import assert from 'node:assert/strict';
import test from 'node:test';
import { currentLabel, normalizeMarket, normalizePressure, pressureCommand, priceCategories, priceKey }
    from '../../alpha-050-rules-rc/js/world-domain.mjs';
import { prices } from '../../alpha-050-rules-rc/js/prices-data.mjs';
import { rules, searchRules } from '../../alpha-050-rules-rc/js/rules-data.mjs';

const data=()=>normalizePressure({
    current:'first',
    places:{first:{label:'Area A',pressure:0,circles:{one:{capacity:3,load:0,failed:false}}},
        second:{label:'Area B',pressure:0}, special:{label:'Area C',pressure:null}},
});
const command=(state,kind,params={})=>pressureCommand(state,{id:'event-'+kind,kind,placeId:'first',at:10,...params});

test('zero-level casts affect the local ambient value and are idempotent',()=>{
    const initial=data();
    const next=command(initial,'cast',{amount:0});
    assert.equal(initial.places.first.pressure,0);
    assert.equal(next.places.first.pressure,1);
    assert.equal(next.places.second.pressure,0);
    assert.equal(command(next,'cast',{amount:0}),null);
});
test('circle capacity confines what fits and records every point of overflow',()=>{
    const next=command(data(),'cast',{circleId:'one',amount:104});
    assert.equal(next.places.first.circles.one.load,3);
    assert.equal(next.places.first.pressure,101);
    assert.equal(next.places.first.circles.one.failed,false);
    assert.equal(next.history['event-cast'].ambient,101);
    assert.equal(next.history['event-cast'].confined,3);
});
test('collapse spills only once, then manual restore leaves ambient untouched',()=>{
    const loaded=command(data(),'load',{circleId:'one',amount:3});
    const ended=command(loaded,'fail',{circleId:'one'});
    assert.deepEqual(ended.places.first.circles.one,{capacity:3,load:0,failed:true,compromised:false});
    assert.equal(ended.places.first.pressure,3);
    assert.equal(command(ended,'fail',{circleId:'one'}),null);
    assert.throws(()=>command(ended,'fail',{id:'some-other-event',circleId:'one'}));
    assert.equal(command(ended,'restore',{circleId:'one'}).places.first.pressure,3);
});
test('collapsed ambient remains a distinct non-numeric case',()=>{
    assert.throws(()=>command(data(),'cast',{placeId:'special',amount:1}),/numerica/);
    const next=command(data(),'pressure',{placeId:'special',amount:0});
    assert.equal(next.places.special.pressure,0);
});
test('seed requires empty state and localities project a name only',()=>{
    const initial=command(normalizePressure(),'seed',{state:data()});
    assert.equal(currentLabel(initial),'Area A');
    assert.equal(currentLabel(command(initial,'current',{placeId:'second'})),'Area B');
    assert.throws(()=>command(initial,'seed',{id:'other',state:data()}),/vuoto/);
});
test('price normalization retains marked currency and sorts variable values separately',()=>{
    assert.equal(priceKey('2,500 gp'),250000);
    assert.equal(priceKey('1,5 ma'),15);
    assert.equal(priceKey('5 cp per mile'),5);
    assert.equal(priceKey('1 mo al giorno'),100);
    assert.equal(priceKey('Variabile'),null);
    assert.equal(priceKey('Caster level × spell level × 10 gp'),null);
});
test('catalogue covers all approved categories with sourced fixed prices and immutable originals',()=>{
    assert.deepEqual(new Set(prices.map(item=>item.category)),new Set(priceCategories));
    const priced=prices.find(item=>priceKey(item.original??'')!==null);
    const original=priced.original;
    assert.ok(priced.source.startsWith('https://www.d20srd.org/'));
    assert.equal(normalizeMarket({entries:{[priced.id]:{price:'7 mo'}}}).entries[priced.id].price,'7 mo');
    assert.equal(priced.original,original);
});
test('regulated tables cover 1–100, 1–6, and the four anatomical groups',()=>{
    const byId=id=>rules.find(rule=>rule.id===id);
    assert.deepEqual(byId('defects').tables[0].rows.map(row=>row[0]),Array.from({length:100},(_,i)=>i+1));
    assert.deepEqual(byId('backlash').tables[0].rows.map(row=>row[0]),[1,2,3,4,5,6]);
    assert.deepEqual(byId('injuries').tables.map(table=>table.rows.length),[4,4,4,4]);
    assert.match(byId('healing').answer,/2 giorni.*4 di attività/);
});
test('Italian search matches synonyms and category filters',()=>{
    assert.ok(searchRules('imboscata').some(rule=>rule.id==='initiative'));
    assert.ok(searchRules('convalescenza','Trauma').some(rule=>rule.id==='healing'));
    assert.deepEqual(searchRules('imboscata','Magia'),[]);
});
