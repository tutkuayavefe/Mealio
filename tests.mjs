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
test('one available ingredient excludes incomplete meals', () =>
  assert.deepEqual(search(['a']), ['Pilav']));
test('extra pantry items are allowed and more complete matches rank first', () =>
  assert.deepEqual(search(['a','b','c']), ['Tavuklu pilav','Izgara','Pilav']));
test('unknown ingredient returns no saved meals', () => assert.deepEqual(search(['c']), []));
test('ingredient and text filters intersect', () =>
  assert.deepEqual(search(['b'], 'PİRİNÇ'), []));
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
