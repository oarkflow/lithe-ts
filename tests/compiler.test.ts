import test from 'node:test';
import assert from 'node:assert/strict';
import { transformJSX, compileModule } from '../src/compiler/jsx.ts';
import { semanticTypecheck } from '../src/compiler/typecheck.ts';
import { treeShakeModule } from '../tools/tree-shake.ts';

test('JSX compiler transforms elements, components, fragments and expressions', () => {
	const source = `const x=<><div class="x">Hello {name}</div><Card value={count}/></>;`;
	const out = transformJSX(source);
	assert.match(out, /h\(Fragment/); assert.match(out, /(?:h\("div"|compiledTemplate\()/); assert.match(out, /h\(Card/); assert.match(out, /\(name\)/);
});

test('module compiler injects runtime when JSX exists', () => {
	const out = compileModule(`export default function A(){return <div/>}`, { runtimeImport: '@oarkflow/lithe/dom' }).code;
	assert.match(out, /import \{ h, Fragment \}/); assert.match(out, /staticTemplate\("<div><\/div>"\)/);
});


test('member components are never compiled as native elements', () => {
	const out = compileModule(`mount(root, <router.View/>);`, { runtimeImport: '@oarkflow/lithe/dom' }).code;
	assert.match(out, /h\(router\.View/);
	assert.doesNotMatch(out, /<router\.View|staticTemplate\([^)]*router\.View/);
});

test('compiled native templates preserve dynamic JSX child functions', () => {
	const out = transformJSX(`<h1>{() => i18n.t('title')}</h1>`);
	assert.match(out, /compiledTemplate\([^\n]+\[\(\(\) => i18n\.t\('title'\)\)\]\)/);
	assert.doesNotMatch(out, /\[\(\(\) => \(\(\) =>/);
});

test('compiler folds a nested native subtree with dynamic attributes into one template', () => {
	const out = transformJSX(`<tr class={() => selected.value ? 'on' : ''}><td>{row.id}</td><td><a>{row.label}</a></td></tr>`);
	assert.match(out, /^compiledTemplate\(/);
	assert.match(out, /data-lithe-a0/);
	assert.doesNotMatch(out, /compiledElement/);
});

test('captured event extraction ignores TypeScript as-assertion identifiers', () => {
	const out = compileModule(`<input type="checkbox" onChange={(e: Event) => onToggle(todo.id, (e.currentTarget as HTMLInputElement).checked)} />`, { filename: 'TodoList.tsx', typescript: true });
	assert.match(out.code, /capturedEventSymbol/);
	assert.match(out.code, /\bonToggle\b/);
	assert.match(out.code, /\btodo\b/);
	assert.doesNotMatch(out.code, /\bas\b|HTMLInputElement/);
	assert.equal(out.eventHandlers.length, 1);
	assert.doesNotMatch(out.eventHandlers[0].code, /\bas\b|HTMLInputElement/);
});

test('semantic typecheck reports unsupported advanced TypeScript as warnings', () => {
	const result = semanticTypecheck('type Maybe<T> = T extends string ? T : never; type K = keyof Maybe<string>;', { filename: 'advanced.ts' });
	assert.equal(result.ok, true);
	assert.ok(result.issues.some(x => x.code === 'TS_UNSUPPORTED_CONDITIONAL' && x.severity === 'warning'));
	assert.ok(result.issues.some(x => x.code === 'TS_UNSUPPORTED_KEYOF' && x.severity === 'warning'));
});

test('tree shaking on large modules stays fast enough for production builds', () => {
	const exportsList: string[] = [];
	for (let i = 0; i < 1200; i++) exportsList.push(`export const val${i} = ${i};`);
	const unusedList: string[] = [];
	for (let i = 0; i < 1800; i++) unusedList.push(`const dead${i} = ${i};`);
	const source = [
		"import { keep } from './dep';",
		...exportsList,
		...unusedList,
		"export function keep() { return 1; }",
		"export function unused() { return 2; }",
		"export const used = keep();",
		"const unrelated = 10;",
		"export default used;",
	].join('\n');

	const start = Date.now();
	const result = treeShakeModule(source, new Set(['keep', 'default']), { entry: false });
	const elapsed = Date.now() - start;

	assert.ok(result.code.includes('keep'));
	assert.ok(elapsed < 2500, `tree shake took too long: ${elapsed}ms`);
});
