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

test('category filter keeps private try recipes separate; text/pantry filters still intersect', () => {
  const categoryData = { ...data, meals: [
    ...data.meals,
    {name:'Denemelik pirinç', ingredientIds:['a'], category:'to_try'},
    {name:'Denemelik tavuk', ingredientIds:['b'], category:'to_try'},
    {name:'Denemelik tavuklu pilav', ingredientIds:['a','b'], category:'to_try'},
  ] };
  function result(category, ids = [], value = '', readyOnly = false) {
    const app = helpers('app.js', 'normalized', 'imageUrl', {
      data:categoryData, selected:new Set(ids),
      els:{search:{value}, readyOnly:{checked:readyOnly},
        categoryPicker:{querySelector(){return {dataset:{category}}}}},
    });
    return Array.from(app.visibleMeals(), item=>item.meal.name);
  }
  assert.deepEqual(result('archive'), ['Izgara','Pilav','Tavuklu pilav']);
  assert.deepEqual(result('to_try'), ['Denemelik pirinç','Denemelik tavuk','Denemelik tavuklu pilav']);
  assert.deepEqual(result('to_try', ['a']), ['Denemelik pirinç','Denemelik tavuklu pilav']);
  assert.deepEqual(result('to_try', ['a'], 'TAVUK'), ['Denemelik tavuklu pilav']);
  assert.deepEqual(result('to_try', ['a'], '', true), ['Denemelik pirinç']);
});

test('private category picker is available for member but hidden for archive-only guest', () => {
  function check(guestMode) {
    const buttons = ['archive','to_try'].map(category=>({dataset:{category},setAttribute(name,value){this[name]=value}}));
    const categoryPicker = {hidden:true,querySelectorAll(){return buttons}};
    const resultsTitle = {textContent:''};
    const app = helpers('app.js', 'normalized', 'renderIngredients', {
      data:{ingredients:[],meals:[]}, guestMode,
      els:{categoryPicker,resultsTitle},
      renderIngredients(){},renderMeals(){},renderFormIngredients(){},
    });
    app.changeCategory('to_try');
    assert.equal(buttons[1]['aria-pressed'], 'true');
    app.setData(data);
    assert.equal(categoryPicker.hidden, guestMode);
    if (guestMode) {
      assert.equal(buttons[0]['aria-pressed'], 'true');
      assert.equal(buttons[1]['aria-pressed'], 'false');
      assert.equal(resultsTitle.textContent, 'Yemeklerin');
    } else assert.equal(buttons[1]['aria-pressed'], 'true');
  }
  check(true); check(false);
});

// Exercise the real cloud-store functions with an isolated fake client.
function cloudStore(client) {
  const source = readFileSync(new URL('./src/cloud-store.js',import.meta.url),'utf8')
    .replace(/^import .*?;\s*/m,'').replace(/export async function /g,'async function ');
  const context = {getCloudClient:async()=>client,getHouseholdId:async()=> 'household', Blob,
    crypto:{randomUUID:()=> 'e38b2bf0-08d4-4a68-a056-f693ff3be88e'}};
  runInNewContext(source,context);
  return context;
}

test('cloud save sends category plus photo-preservation flag and preserves omitted category on edit', async () => {
  let current = null;
  const rpcCalls = [];
  const query = {select(){return this},eq(){return this},maybeSingle(){return {data:current,error:null}}};
  const client = {from(table){assert.equal(table,'meals');return query},
    async rpc(name,args){rpcCalls.push({name,args});return {error:null}}};
  const store = cloudStore(client);
  const saved = await store.saveMeal({name:'  Yeni Tarif ', ingredientIds:['a','a'], category:'to_try', photo:null});
  assert.equal(saved.category, 'to_try');
  assert.equal(rpcCalls[0].name, 'save_household_meal_v2');
  const first = rpcCalls[0].args;
  assert.equal(first.target_household_id,'household');
  assert.equal(first.target_category,'to_try');
  assert.equal(first.clear_inline_photo,true);
  assert.deepEqual(Array.from(first.ingredient_ids), ['a']);
  current = {id:saved.id, category:'to_try', photo_path:null, updated_at:'old'};
  const updated = await store.saveMeal({id:saved.id,name:'Yeni Tarif',ingredientIds:['a'],expectedTime:'old'});
  assert.equal(updated.category,'to_try');
  assert.equal(rpcCalls[1].args.target_category,'to_try');
  assert.equal(rpcCalls[1].args.clear_inline_photo,false);
  await store.saveMeal({id:saved.id,name:'Yeni Tarif',ingredientIds:['a'],expectedTime:'old',category:'archive'});
  assert.equal(rpcCalls[2].args.target_category,'archive');
});

test('cloud load maps private recipe category and embedded photo; storage photo still uses signed URL', async () => {
  const inline = 'data:image/jpeg;base64,abc=';
  const tables = {ingredients:[{id:'a',name:'Elma',normalized_name:'elma'}], meals:[
    {id:'m1',name:'Yeni',category:'to_try',photo_inline:inline,photo_path:null,meal_ingredients:[{ingredient_id:'a'}]},
    {id:'m2',name:'Eski',photo_path:'household/m2/photo.jpg'},
  ]};
  const selectedFields = {};
  const store = cloudStore({from(table){return {select(fields){selectedFields[table]=fields;return this},eq(column,value){assert.equal(column,'household_id');assert.equal(value,'household');return {data:tables[table],error:null}}}},
    storage:{from(bucket){assert.equal(bucket,'meal-photos');return {createSignedUrls(paths){assert.deepEqual(Array.from(paths),['household/m2/photo.jpg']);return {data:[{path:paths[0],signedUrl:'https://example.test/signed'}],error:null}}}}}});
  const result = await store.listData();
  assert.match(selectedFields.meals,/\bcategory\b/);
  assert.match(selectedFields.meals,/\bphoto_inline\b/);
  assert.equal(result.meals[0].category,'to_try');
  assert.equal(result.meals[0].photoUrl,inline);
  assert.deepEqual(Array.from(result.meals[0].ingredientIds),['a']);
  assert.equal(result.meals[1].category,'archive');
  assert.equal(result.meals[1].photoUrl,'https://example.test/signed');
});

test('guest SQL predicates exclude private meals, private-only ingredient links and photo paths', () => {
  // Source-contract checks, not a substitute for guest-role integration tests against the database.
  const sql = readFileSync(new URL('./recipe-categories.sql',import.meta.url),'utf8');
  assert.match(sql,/i\.id and m\.category='archive'/);
  assert.match(sql,/where m\.category='archive'/);
  assert.match(sql,/m\.photo_path=object_name and m\.category='archive'/);
  assert.match(sql,/grant execute on function public\.save_household_meal_v2\([^)]*\) to authenticated/);
  assert.doesNotMatch(sql,/grant execute on function public\.save_household_meal_v2\([^)]*\) to (?:public|anon)/i);
});

test('local store persists recipe category, keeps it on photo-only/normal edit and defaults old recipes to archive', async () => {
  const source = readFileSync(new URL('./src/store.js',import.meta.url),'utf8');
  const start = source.indexOf('export async function saveMeal(');
  const end = source.indexOf('export async function deleteMeal(',start);
  const meals = new Map([['legacy',{id:'legacy',name:'Eski',createdAt:'before',ingredientIds:['a']}] ]);
  const context = {
    Blob, normalizeName(name){return {name,normalizedName:name.toLocaleLowerCase('tr')}},makeId:()=> 'new-id',
    openDatabase:async()=>({transaction(){return {objectStore(name){return name==='meals'
      ? {get:id=>meals.get(id),put:meal=>meals.set(meal.id,meal)}
      : {get:id=>id==='a'?{id}:undefined}},abort(){}}}}),
    transactionDone:async()=>{},requestResult:async result=>result,
  };
  runInNewContext(source.slice(start,end).replace('export async','async'),context);
  const saved = await context.saveMeal({name:'Deneme',ingredientIds:['a'],category:'to_try'});
  assert.equal(saved.category,'to_try');
  assert.equal(meals.get('new-id').category,'to_try');
  await context.saveMeal({id:saved.id,name:'Deneme',ingredientIds:['a']});
  assert.equal(meals.get(saved.id).category,'to_try');
  await context.saveMeal({id:saved.id,name:'Deneme',ingredientIds:['a'],category:'archive'});
  assert.equal(meals.get(saved.id).category,'archive');
  await context.saveMeal({id:'legacy',name:'Eski',ingredientIds:['a']});
  assert.equal(meals.get('legacy').category,'archive');
  await assert.rejects(context.saveMeal({id:'legacy',name:'Eski',ingredientIds:['a'],category:'unknown'}), /Invalid recipe category/);
});

test('Taste filters work within each collection', () => {
  for (const category of ['archive','to_try']) {
    const meals = ['Tuzlu Kurabiye','Pide','Elmalı Kurabiye','Kek','Kekikli Tavuk'].map(name=>({name,category}));
    meals.push({name:'Başka Kek',category:category==='archive'?'to_try':'archive'});
    for (const taste of ['sweet','savory','all']) {
      const app = helpers('app.js','normalized','imageUrl',{
        data:{meals,ingredients:[]}, selected:new Set(),
        els:{search:{value:''},tastes:{querySelector:()=>({dataset:{taste}})},
          categoryPicker:{querySelector:()=>({dataset:{category}})}}
      });
      const names = Array.from(app.visibleMeals(), item=>item.meal.name);
      assert.deepEqual(names, taste==='sweet'?['Elmalı Kurabiye','Kek']:taste==='savory'?['Kekikli Tavuk','Pide','Tuzlu Kurabiye']:['Elmalı Kurabiye','Kek','Kekikli Tavuk','Pide','Tuzlu Kurabiye']);
    }
  }
});
