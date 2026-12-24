import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Exercise the production helpers without starting the browser or touching a real archive.
function helpers(file, start, end, context = {}) {
  const source = readFileSync(new URL('./src/' + file, import.meta.url), 'utf8');
  const first = source.indexOf('function ' + start + '(');
  const last = source.indexOf('function ' + end + '(', first);
  assert.ok(first >= 0 && last > first, 'Missing helper boundary in ' + file);
  runInNewContext(source.slice(first, last), context);
  return context;
}
const data = {
  ingredients: [{id:'a', name:'Pirinç'}, {id:'b', name:'Tavuk göğsü'}],
  meals: [
    {name:'Pilav', ingredientIds:['a']},
    {name:'Tavuklu pilav', ingredientIds:['a','b']},
    {name:'Izgara', ingredients:[{ingredientId:'b'}]},
  ],
};
function search(ids, value = '') {
  const app = helpers('app.js', 'normalized', 'imageUrl', {
    data, selected: new Set(ids), els: {search: {value}},
  });
  return Array.from(app.visibleMeals(), item => item.meal.name);
}
test('empty filter lists the archive', () => assert.equal(search([]).length, 3));
test('one selected ingredient includes complete and partial meals, complete first', () =>
  assert.deepEqual(search(['a']), ['Pilav','Tavuklu pilav']));
test('extra pantry items are allowed and more complete matches rank first', () =>
  assert.deepEqual(search(['a','b','c']), ['Tavuklu pilav','Izgara','Pilav']));
test('unknown ingredient returns no saved meals', () => assert.deepEqual(search(['c']), []));
test('ingredient and text filters intersect', () =>
  assert.deepEqual(search(['b'], 'PİRİNÇ'), ['Tavuklu pilav']));
test('Turkish ingredient search ignores case, repeated spaces and combining marks', () =>
  assert.deepEqual(search([], ' TAVUK   GÖĞSÜ '.normalize('NFD')), ['Izgara','Tavuklu pilav']));
test('Turkish dotless I is searchable', () => assert.deepEqual(search([], 'ızgara'), ['Izgara']));
test('ingredient duplicate keys agree across stores', () => {
  const local = helpers('store.js', 'normalizeName', 'requestResult');
  const cloud = helpers('cloud-store.js', 'normalize', 'makeId');
  for (const value of ['  YEŞİL   IŞIK ', 'Yeşil ışık'.normalize('NFD')]) {
    assert.equal(local.normalizeName(value).normalizedName, 'yeşil ışık');
    assert.equal(cloud.normalize(value), 'yeşil ışık');
  }
  assert.throws(() => local.normalizeName('   '));
});

test('partial match displays correct count and missing ingredient', () => {
  const app = helpers('app.js', 'normalized', 'imageUrl', {
    data, selected: new Set(['a']), els: {search: {value:''}},
  });
  const result = app.visibleMeals().find(item => item.meal.name === 'Tavuklu pilav');
  assert.equal(app.matchLabel(result), '1/2 malzeme hazır · Eksik: Tavuk göğsü');
  assert.equal(app.matchLabel(app.visibleMeals()[0]), 'Tüm malzemeler hazır (1/1)');
});

test('optional ready-only filter preserves original all-ingredients behavior', () => {
  const app = helpers('app.js', 'normalized', 'imageUrl', {
    data, selected: new Set(['a']), els:{search:{value:''},readyOnly:{checked:true}},
  });
  assert.deepEqual(Array.from(app.visibleMeals(), item=>item.meal.name), ['Pilav']);
});

test('guest login does not authenticate or create an account', async () => {
  const guest = { disabled:false };
  const submit = { disabled:false };
  const message = { textContent:'' };
  const form = { reset(){this.resetCalled=true}, querySelector(){return submit} };
  const dialog = { querySelector(s){return s==='form'?form:s==='#guest-login'?guest:message},addEventListener(){},showModal(){this.open=true},close(){this.open=false} };
  const exit = {hidden:true};
  const source = readFileSync(new URL('./src/cloud-client.js', import.meta.url),'utf8');
  const start = source.indexOf('async function authenticate()'), end = source.indexOf('// A guest uses');
  const context = {document:{querySelector:s=>s==='#login'?dialog:exit},
    getCloudClient:async()=>({auth:{getSession:async()=>({data:{session:null}}),signInWithPassword:()=>{throw Error('must not sign in')},onAuthStateChange:()=>{throw Error('must not subscribe')}}})};
  runInNewContext(source.slice(start,end),context);
  const pending = context.authenticate();
  await new Promise(resolve=>setImmediate(resolve));
  guest.onclick();
  assert.equal(await pending,'guest');
  assert.equal(exit.textContent,'Giriş yap');
  assert.equal(exit.hidden,false);
  assert.equal(dialog.open,false);
});
test('guest recipe detail hides edit/delete/photo actions; member detail keeps them', () => {
  function html(guestMode) {
    const source = readFileSync(new URL('./src/app.js',import.meta.url),'utf8');
    const start = source.indexOf('function openDetails('), end=source.indexOf('function showFormError(');
    const context={guestMode,data:{meals:[{id:'m',name:'Pilav',instructions:'Pişir.'}]},imageUrl:()=>'',namesFor:()=>['Pirinç'],escapeHTML:String,els:{detailContent:{},detailDialog:{showModal(){}}}};
    runInNewContext(source.slice(start,end),context);
    context.openDetails('m');
    return context.els.detailContent.innerHTML;
  }
  assert.match(html(true),/Pilav/);
  assert.doesNotMatch(html(true),/data-action="(?:edit-meal|delete-meal|edit-photo)"/);
  for (const action of ['edit-meal','delete-meal','edit-photo']) assert.ok(html(false).includes('data-action="'+action+'"'));
});
test('guest action guard blocks all mutating actions even if controls are injected', async () => {
  const source = readFileSync(new URL('./src/app.js',import.meta.url),'utf8');
  const start=source.indexOf('async function handleClick('),end=source.indexOf('els.meals.addEventListener(',start);
  const writeActions=new Set(['new-meal','new-ingredient','edit-photo','edit-meal','delete-meal','remove-photo','add-inline-ingredient']);
  const context={guestMode:true,writeActions};
  runInNewContext(source.slice(start,end),context);
  for(const action of writeActions) await context.handleClick({target:{closest:s=>s==='[data-action]'?{dataset:{action}}:null}});
});
