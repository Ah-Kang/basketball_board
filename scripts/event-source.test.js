import test from 'node:test';
import assert from 'node:assert/strict';
import {eventSourceLabel} from '../public/ui-events.js';

test('cafe source names use consistent short labels',()=>{
  for(const sourceCafe of ['BDR 동아리농구방','동아리 농구 카페','BDR'])assert.equal(eventSourceLabel({sourceCafe}),'BDR');
  for(const sourceCafe of ['NSB 농심','콘로우 농구 카페','cornrow'])assert.equal(eventSourceLabel({sourceCafe}),'NSB 농심');
});
test('native and unknown sources are not mislabelled as a known cafe',()=>{
  assert.equal(eventSourceLabel({sourceKind:'native'}),'바스켓');
  assert.equal(eventSourceLabel({sourceCafe:'다른 카페'}),'다른 카페');
  assert.equal(eventSourceLabel({}),'카페');
});
