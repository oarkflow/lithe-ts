import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { declarationCoverage, typecheckProject } from '../tools/typecheck.ts';
import { generateTypes } from '../tools/types.ts';
import { checkProject } from '../tools/check.ts';
import { buildLibraryPackage } from '../tools/build-library.ts';
import { prefetchBudget, deviceProfile } from '../src/core/adaptive.ts';
import { signal } from '../src/core/reactive.ts';
import { compiledTemplate } from '../src/dom/dom.ts';
import { renderToString } from '../src/server/ssr.ts';
import { onCorrelation } from '../src/observability/carrier.ts';
import { createRouter } from '../src/router/router.ts';
import { minifyJS } from '../tools/minify.ts';

test('JavaScript minifier preserves numeric separators in emitted literals', () => {
  assert.equal(minifyJS('const ttl = 60_000;'), 'const ttl=60_000;\n');
});

test('JavaScript minifier keeps spaced division after a closing parenthesis', () => {
  assert.equal(minifyJS('const seconds = (now - last) / 1000;'), 'const seconds=(now-last)/1000;\n');
});

async function tempProject(prefix='lithe-release-') {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),prefix));
  await fs.mkdir(path.join(root,'src'),{recursive:true});
  return root;
}

test('all official runtime exports are covered by shipped declarations', async () => {
  const issues=await declarationCoverage();
  assert.deepEqual(issues,[]);
});

test('core library build emits only reactive DOM package surface', async () => {
  const out=await fs.mkdtemp(path.join(os.tmpdir(),'lithe-lib-'));
  try {
    const result=await buildLibraryPackage({outDir:out,mode:'core'});
    assert.ok(result.files.includes('package.json'));
    assert.ok(result.files.includes('src/core/index.js'));
    assert.ok(result.files.includes('src/signals.js'));
    assert.ok(result.files.includes('src/dom/index.js'));
    assert.equal(result.files.includes('src/core/types.js'),false);
    assert.ok(result.files.includes('types/exports/core.d.ts'));
    assert.equal(result.files.some(x=>x.startsWith('src/router/')),false);
    assert.equal(result.files.some(x=>x.startsWith('src/server/')),false);
    assert.equal(result.files.some(x=>x.startsWith('src/data/')),false);
    assert.equal(result.files.some(x=>x.startsWith('cli/')),false);
    assert.equal(result.files.some(x=>x.startsWith('tools/')),false);
    assert.equal(result.files.some(x=>x.startsWith('src/compiler/')),false);
    assert.equal(result.files.some(x=>x.startsWith('src/plugins/')),false);
    assert.equal(result.files.some(x=>x.startsWith('examples/')),false);
    // The raw-byte budget has headroom above the original threshold for two
    // reasons: (1) the minifier no longer joins statements across original
    // line breaks (see tools/minify.ts) — doing so relied on a fixed
    // allowlist of ASI keywords and silently produced invalid/incorrect
    // output for any other semicolon-less statement boundary; preserved
    // newlines are whitespace gzip removes almost for free. (2) real
    // hydration support was added for For/Index/Portal/Island (claiming
    // SSR DOM instead of falling back to a full client remount) and array
    // mutator methods (push/splice/etc) on state() now batch their
    // notifications, both real functionality, not bloat. The
    // network-relevant gzip budget is unchanged and still comfortably
    // enforced below.
    // Bumped from 100_000: the <For> keyed-diff loop reading each row's
    // array element once instead of up to four times, and native elements
    // with multiple reactive attributes sharing one effect instead of one
    // each, both add a little code for a real, measured win (see
    // browser-methodology.md "round 3" and the multi-attribute-effect
    // section) — not bloat.
    // Bumped from 101_000 for the measured round-5 small-edit paths: direct
    // two-row swap and splice-aware single removal, plus Set promotion for
    // high-fan-out dependencies. These cut swap/removal by more than half.
    // Bumped for round 6's whole-native-subtree templates, lazy list-index
    // signals, and compiled-attribute hydration. This buys a measured 17%
    // create and 33% keyed-swap improvement; gzip remains separately capped.
    // Bumped from 108_000 for round 7: O(1) dependency-tracking dedup in
    // Observer/ComputedImpl (was O(n) Array.indexOf per tracked read, O(n^2)
    // per evaluation), an O(n) index-based scheduler drain (was O(n^2) via
    // Array.shift()), a single-pass store.patch merge (was a cached-plan
    // scheme that still re-walked the tree twice), and a <For> pure-append
    // fast path that measured a 13x speedup for sequential appends onto a
    // large list (621ms -> 47ms for 500 appends onto a 2,000-row list) — the
    // dominant real-world list-growth pattern (infinite scroll, live feeds)
    // that the general keyed-diff path previously paid full Map+LIS cost for
    // on every single append. Also: compiled templates now hoist native
    // subtrees across component-child boundaries (a component tag becomes a
    // binding marker like any other {expr}, instead of disqualifying the
    // whole enclosing template), closing the main structural gap against
    // SolidJS's per-mount cost for the common "native wrapper around
    // component children" shape.
    // Bumped from 108_500: compiled-template content bindings were not
    // actually being hydrated at all (claimCompiledTemplate searched for
    // <!--l:s:N-->/<!--l:e:N--> marker pairs that renderCompiledTemplate
    // never emits for ordinary bindings — only named-signal resume markers
    // happen to use that format, on an unrelated page-wide counter — so
    // every plain {expr} content binding inside a compiled template
    // silently never became reactive after hydration). Fixed by walking the
    // cached offline template shape in lockstep with the live SSR DOM and
    // handing each binding's position to setupDynamicRegion — the same
    // structural claim() mechanism ordinary dynamic children already use —
    // instead of any marker protocol. Gzip remains separately capped below.
    // The same-key immutable row replacement fast path keeps unchanged keyed
    // rows and their scopes in place instead of running the full list diff.
    // A five-sample browser run reduced update10th from 2.5ms to 1.7ms in the
    // same Chrome/macOS setup; a later 15-sample median was 1.9ms. The current
    // artifact is 112,009 raw bytes and
    // 33,061 gzip bytes. Keep explicit headroom while retaining the compressed
    // budget as the network-facing limit.
    assert.ok(result.runtimeBytes<112_500,`core runtime is ${result.runtimeBytes} bytes`);
    // Bumped from 30_000: a real-browser CPU profile of a 1,000-row keyed
    // list (benchmarks/browser-methodology.md) found three dominant costs —
    // per-row owner/effect allocation, re-parsing+re-walking a compiled
    // template's markers on every mount, and a full Map rebuild in <For>'s
    // keyed diff on every update. Fixing those (dom.ts's templateRecipe
    // cache and __mountChild's no-scope primitive fast path; control.ts's
    // persistent state.byKey and the longest-stable-run reposition, which
    // replaced an O(list length) DOM-touching cascade with O(rows that
    // actually moved) for reorders/swaps) measurably improved every one of
    // the affected real-browser benchmark scenarios, at the cost of ~150
    // gzip bytes for the added logic. That's a fair trade, not bloat.
    // Bumped from 31_000 by 500 bytes for round 5, then to 32.5 KB for round
    // 6's compiler/runtime template protocol. The current artifact is 33,061
    // gzip bytes; keep a 33.5 KB compressed cap on this runtime surface.
    assert.ok(result.runtimeGzipBytes<33_500,`core runtime gzip is ${result.runtimeGzipBytes} bytes`);
    assert.ok(result.declarationBytes<25_000,`core declarations are ${result.declarationBytes} bytes`);
    const declarations=await fs.readFile(path.join(out,'types/lithe.d.ts'),'utf8');
    assert.match(declarations,/declare module '@oarkflow\/lithe\/core'/);
    assert.match(declarations,/interface SignalOptions/);
    assert.match(declarations,/interface ObserverOptions/);
    assert.doesNotMatch(declarations,/declare module '@oarkflow\/lithe\/router'/);
    const pkg=JSON.parse(await fs.readFile(path.join(out,'package.json'),'utf8'));
    for (const value of Object.values(pkg.exports) as Array<{ types?: string; import?: string }>) {
      for (const target of [value.types, value.import]) if (target) await fs.access(path.join(out, target.slice(2)));
    }
    const runtime=await import(pathToFileURL(path.join(out,'src/runtime/index.js')).href);
    const count=runtime.signal(1);
    assert.equal(count.value,1);
    const signals=await import(pathToFileURL(path.join(out,'src/signals.js')).href);
    assert.equal(signals.signal(2).value,2);

    const consumer=await fs.mkdtemp(path.join(os.tmpdir(),'lithe-consumer-'));
    try {
      const packageDir=path.join(consumer,'node_modules','@oarkflow');
      await fs.mkdir(packageDir,{recursive:true});
      await fs.symlink(out,path.join(packageDir,'lithe'),'dir');
      const entry=path.join(consumer,'index.mjs');
      await fs.writeFile(entry,`import { signal, createRoot, mount } from '@oarkflow/lithe';\nexport { signal, createRoot, mount };\n`);
      const consumerRuntime=await import(pathToFileURL(entry).href);
      assert.equal(consumerRuntime.signal(3).value,3);
      assert.equal(typeof consumerRuntime.createRoot,'function');
      assert.equal(typeof consumerRuntime.mount,'function');
    } finally { await fs.rm(consumer,{recursive:true,force:true}); }
  } finally { await fs.rm(out,{recursive:true,force:true}); }
});

test('runtime library build emits app modules without CLI tooling or examples', async () => {
  const out=await fs.mkdtemp(path.join(os.tmpdir(),'lithe-runtime-'));
  try {
    const result=await buildLibraryPackage({outDir:out,mode:'runtime'});
    assert.ok(result.files.includes('src/router/index.js'));
    assert.ok(result.files.includes('src/server/index.js'));
    assert.ok(result.files.includes('src/data/index.js'));
    assert.equal(result.files.some(x=>x.startsWith('cli/')),false);
    assert.equal(result.files.some(x=>x.startsWith('tools/')),false);
    assert.equal(result.files.some(x=>x.startsWith('examples/')),false);
    const pkg=JSON.parse(await fs.readFile(path.join(out,'package.json'),'utf8'));
    assert.equal(pkg.main,'./src/runtime/index.js');
    assert.equal(pkg.module,'./src/runtime/index.js');
    assert.equal(pkg.exports['.'].import,'./src/runtime/index.js');
    assert.equal(pkg.exports['.'].types,'./types/exports/index.d.ts');
  } finally { await fs.rm(out,{recursive:true,force:true}); }
});

test('full library build emits CLI and tooling without examples', async () => {
  const out=await fs.mkdtemp(path.join(os.tmpdir(),'lithe-full-'));
  try {
    const result=await buildLibraryPackage({outDir:out,mode:'full'});
    assert.ok(result.files.includes('cli/lithe.js'));
    assert.equal(result.files.some(file => !file.endsWith('.d.ts') && /\.(?:ts|tsx|jsx|map)$/.test(file)), false, 'published implementation must contain compiled JavaScript only');
    assert.ok(result.files.includes('tools/build.js'));
    assert.ok(result.files.includes('src/compiler/jsx.js'));
    assert.ok(result.files.includes('src/plugins/vite.js'));
    assert.equal(result.files.some(x=>x.startsWith('examples/')),false);
    const pkg=JSON.parse(await fs.readFile(path.join(out,'package.json'),'utf8'));
    assert.equal(pkg.name,'@oarkflow/lithe');
    assert.equal(pkg.private,undefined);
    assert.equal(pkg.publishConfig.access,'public');
    assert.equal(pkg.sideEffects,false);
    assert.equal(pkg.bin.lithe,'cli/lithe.js');
    assert.equal(pkg.main,'./src/runtime/index.js');
    assert.equal(pkg.module,'./src/runtime/index.js');
    assert.equal(pkg.exports['./runtime'].types,'./types/exports/runtime.d.ts');
    assert.equal(pkg.exports['./runtime'].import,'./src/runtime/index.js');
    assert.equal(pkg.exports['./core'].types,'./types/exports/core.d.ts');
    assert.equal(pkg.exports['./core'].import,'./src/core/index.js');
    const declarations=await fs.readFile(path.join(out,'types/lithe.d.ts'),'utf8');
    assert.match(declarations,/declare module '@oarkflow\/lithe'/);
    assert.doesNotMatch(declarations,/@lithe\//);
    assert.doesNotMatch(declarations,/declare module 'lithe(?:\/|')/);
  } finally { await fs.rm(out,{recursive:true,force:true}); }
});

test('zero-dependency TypeScript/TSX checker accepts modern syntax through platform transformer', async () => {
  const root=await tempProject();
  try {
    await fs.writeFile(path.join(root,'src','main.tsx'),`
      interface Item<T> { value: T }
      enum Mode { Ready='ready' }
      namespace Util { export const n = 1 }
      const box: Item<number> = { value: 2 };
      export const view = <section data-mode={Mode.Ready}>{box.value + Util.n}</section>;
    `);
    const result=await typecheckProject(root);
    assert.equal(result.files,1);
    assert.equal(result.ok,true,JSON.stringify(result.issues,null,2));
  } finally { await fs.rm(root,{recursive:true,force:true}); }
});

test('generated server action declarations preserve annotated input and output types', async () => {
  const root=await tempProject();
  try {
    await fs.writeFile(path.join(root,'src','actions.ts'),`
      type CreateUser = { name: string };
      type User = { id: string; name: string };
      export const createUser = server(async (input: CreateUser): Promise<User> => ({ id: '1', name: input.name }));
    `);
    const result=await generateTypes(root);
    const dts=await fs.readFile(result.out,'utf8');
    assert.match(dts,/"createUser": \(input: CreateUser\) => Promise<User>/);
  } finally { await fs.rm(root,{recursive:true,force:true}); }
});

test('checker rejects transitive secret-tainted dependencies from client code', async () => {
  const root=await tempProject();
  try {
    await fs.writeFile(path.join(root,'src','entry.client.ts'),`import { value } from './shared.ts'; export const client=value;`);
    await fs.writeFile(path.join(root,'src','shared.ts'),`export const value=process.env.API_SECRET;`);
    const result=await checkProject(root);
    assert.equal(result.ok,false);
    assert.ok(result.issues.some(x=>x.code==='SECRET002'),JSON.stringify(result.issues,null,2));
  } finally { await fs.rm(root,{recursive:true,force:true}); }
});

test('SSR resume state contains named-signal text binding graph', async () => {
  const name=`release-count-${Date.now()}`;
  const count=signal(9,{name});
  const html=await renderToString(compiledTemplate('<strong><!--l:0--></strong>',[()=>count]),{resume:true});
  assert.match(html,/<!--l:s:0-->9<!--l:e:0-->/);
  assert.match(html,new RegExp(`"signal":"${name}"`));
  assert.match(html,/"bindings":\{"0":\{"kind":"text"/);
});

test('adaptive policy has deterministic server-safe profile and usable prefetch budget', () => {
  const profile=deviceProfile(),budget=prefetchBudget();
  assert.equal(profile.connection,'unknown');
  assert.equal(profile.lowPower,false);
  assert.equal(budget.enabled,true);
  assert.ok(budget.concurrency>=1);
  assert.ok(budget.distance>=1);
});

test('router navigation emits correlation events through observability bridge', async () => {
  const events=[];const off=onCorrelation(e=>events.push(e));
  try {
    const router=createRouter([{path:'/a',component:()=>null},{path:'/b',component:()=>null}],{initialURL:'https://example.test/a'});
    await router.navigate('/b',{history:false});
    assert.ok(events.some(e=>String(e.type).includes('navigation')),JSON.stringify(events,null,2));
    const correlated=events.filter(e=>String(e.type).includes('navigation'));
    assert.ok(correlated.some(e=>e.id));
    router.dispose?.();
  } finally { off(); }
});
