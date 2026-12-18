const {test} = require('node:test');
const {strict: a} = require('node:assert');
const M = require('../js/wardrobe-model.js');

test('links contain only public IDs and reject malformed or duplicate-only payloads', () => {
  a.equal(M.encodeShare(['fixture-shirt','pants_1']), '#look=fixture-shirt.pants_1');
  a.deepEqual(M.decodeShare('#look=fixture-shirt.pants_1'), ['fixture-shirt','pants_1']);
  for (const invalid of ['#look=first.first','#look=first.%3Cscript%3E','#look=first','other','#look=first..last','#look=a.b.c.d.e.f.g.h.i']) a.deepEqual(M.decodeShare(invalid), []);
});
test('a real discounted price, including zero, triggers a drop; a deleted or unchanged item does not', () => {
  const save = {seenPrice:200};
  a.equal(M.hasDrop(save, {price:199}), true);
  a.equal(M.hasDrop(save, {price:0}), true);
  a.equal(M.hasDrop(save, {price:200}), false);
  a.equal(M.hasDrop(save, undefined), false);
  a.equal(M.hasDrop(save, {price:'100'}), false);
});
test('suggestions use available complementary pieces, favor matching color and sizes, and avoid repeats', () => {
  const shirt = {id:'a',name_en:'Tee',sizes:['2-3'],colors:[{name_en:'blue'}],cat:'boys',stock:2};
  const same = {...shirt,id:'b'};
  const pants = {id:'c',name_en:'Pants',sizes:['2-3'],colors:[{name_en:'blue'}],cat:'boys',stock:3};
  const off = {id:'d',name_en:'Pants',stock:0};
  const shoes = {id:'e',name_en:'Shoes',sizes:['2-3'],colors:[{name_en:'orange'}],stock:2};
  const dress = {id:'f',name_en:'Dress',stock:4};
  const concealed = {id:'g',name_en:'jacket',hidden:true,stock:5};
  a.deepEqual(M.suggestion([shirt],[same,pants,off,shoes,dress,concealed],[]).map((x) => x.id), ['c','e']);
  a.deepEqual(M.suggestion([shirt],[pants],['c']), []);
});
