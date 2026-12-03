import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../public/theme.js',import.meta.url),'utf8');
function mount({stored=null,dark=false,blocked=false}={}) {
  const inputs=['system','light','dark'].map(value=>({value,checked:false}));
  const documentEvents={},windowEvents={},mediaEvents={};
  const media={matches:dark,addEventListener:(name,fn)=>{mediaEvents[name]=fn;}};
  const root={dataset:{}};
  const meta={setAttribute:(name,value)=>{meta[name]=value;}};
  const storage={value:stored,getItem(){if(blocked)throw new Error('blocked');return this.value;},setItem(key,value){if(blocked)throw new Error('blocked');this.value=value;}};
  runInNewContext(source,{
    localStorage:storage,
    window:{matchMedia:()=>media,addEventListener:(name,fn)=>{windowEvents[name]=fn;}},
    document:{documentElement:root,querySelector:()=>meta,querySelectorAll:()=>inputs,addEventListener:(name,fn)=>{documentEvents[name]=fn;}}
  });
  documentEvents.DOMContentLoaded();
  return {root,inputs,meta,storage,
    select:value=>documentEvents.change({target:{value,matches:()=>true}}),
    system:matches=>{media.matches=matches;mediaEvents.change();},
    storageEvent:value=>windowEvents.storage({key:'basket-theme',newValue:value})};
}
test('theme follows the device by default and checks its setting',()=>{
  const page=mount({dark:true});
  assert.equal(page.root.dataset.theme,'dark');
  assert.equal(page.inputs.find(input=>input.checked).value,'system');
  page.system(false);assert.equal(page.root.dataset.theme,'light');
});
test('explicit theme persists across reloads and ignores device changes',()=>{
  const page=mount();page.select('dark');page.system(false);
  assert.equal(page.root.dataset.theme,'dark');assert.equal(page.storage.value,'dark');
  const reload=mount({stored:page.storage.value});
  assert.equal(reload.inputs.find(input=>input.checked).value,'dark');
  assert.equal(reload.meta.content,'#141619');
});
test('switching back to device mode resumes live system updates',()=>{
  const page=mount({stored:'dark'});page.select('system');
  assert.equal(page.root.dataset.theme,'light');
  page.system(true);assert.equal(page.root.dataset.theme,'dark');
});
test('theme works without local storage and invalid choices do not apply',()=>{
  const page=mount({blocked:true});page.select('dark');page.system(false);
  assert.equal(page.root.dataset.theme,'dark');
  page.select('invalid');assert.equal(page.root.dataset.theme,'dark');
});
test('theme settings update when another tab changes the preference',()=>{
  const page=mount();page.storageEvent('dark');
  assert.equal(page.inputs.find(input=>input.checked).value,'dark');
  page.storageEvent(null);assert.equal(page.inputs.find(input=>input.checked).value,'system');
});
