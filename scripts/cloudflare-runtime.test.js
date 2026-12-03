import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

test('public collector runs in workerd and does not follow login redirects', async () => {
  const result = await build({ stdin: { contents: `
    import {collectPublicBoards} from './lib/public-cafe-collector.js';
    export default { async fetch() {
      return Response.json(await collectPublicBoards(undefined,{now:new Date('2026-12-03T00:00:00Z')}));
    }};
  `, resolveDir: process.cwd() }, bundle: true, write: false, format: 'esm', platform: 'browser' });
  let redirected = false;
  let calls = 0;
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: result.outputFiles[0].text, compatibilityDate: '2026-11-29',
    outboundService(request) {
      calls++;
      assert.equal(request.headers.get('cookie'), null);
      if (redirected) return new Response(null, { status: 302, headers: { location: 'https://login.example.test/' } });
      if (request.url.includes('m.cafe.daum.net')) return new Response('articles.push({dataid: 1, fldid: "Dilr", title: "12/5 20시40분 22시40분 강남스포츠문화센터 게스트 모집"});');
      assert.ok(request.url.startsWith('https://apis.naver.com/'));
      return Response.json({ result: { articleList: [{ type: 'ARTICLE', item: { articleId: calls, subject: '12/5 20:00 게스트모집 신현생활문화센터 1층' } }] } });
    }
  }));
  try {
    const first = await (await mf.dispatchFetch('http://localhost/')).json();
    assert.equal(first.events.length, 3);
    assert.deepEqual(first.events.map(e => [e.startTime,e.endTime,e.venue]), [
      ['20:40','22:40','강남스포츠문화센터'],
      ['20:00','','신현생활문화센터 1층'],
      ['20:00','','신현생활문화센터 1층']
    ]);
    assert.ok(first.reports.every(report => report.ok));
    assert.equal(calls, 3);
    redirected = true;
    const second = await (await mf.dispatchFetch('http://localhost/')).json();
    assert.equal(second.events.length, 0);
    assert.ok(second.reports.every(report => !report.ok));
    assert.equal(calls, 6);
  } finally { await mf.dispose(); }
});
