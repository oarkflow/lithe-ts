import fs from 'node:fs/promises';
import path from 'node:path';
import { builtinModules } from 'node:module';

export const FRAMEWORK_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
export const SRC_ROOT = path.join(FRAMEWORK_ROOT, 'src');
export const BUILTINS = new Set([...builtinModules, ...builtinModules.map(x => `node:${x}`)]);

export async function exists(file) {
	try {
		await fs.access(file);
		return true;
	} catch {
		return false;
	}
}

export async function walk(dir) {
	const entries = await fs.readdir(dir, { withFileTypes: true });
	const nested = await Promise.all(entries.map(async (entry) => {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) return await walk(full);
		return [full];
	}));
	return nested.flat();
}

export async function ensureDir(file) {
	await fs.mkdir(path.dirname(file), { recursive: true });
}

export async function copyFile(from, to) {
	await ensureDir(to);
	await fs.copyFile(from, to);
}

export const aliases = {
	'@oarkflow/lithe': 'runtime/index.js',
	'@oarkflow/lithe/runtime': 'runtime/index.js',
	'@oarkflow/lithe/core': 'core/index.js',
	'@oarkflow/lithe/signals': 'signals.js',
	'@oarkflow/lithe/dom': 'dom/index.js',
	'@oarkflow/lithe/router': 'router/index.js',
	'@oarkflow/lithe/data': 'data/index.js',
	'@oarkflow/lithe/forms': 'forms/index.js',
	'@oarkflow/lithe/server': 'server/index.js',
	'@oarkflow/lithe/rpc': 'server/rpc.js',
	'@oarkflow/lithe/worker': 'worker/index.js',
	'@oarkflow/lithe/offline': 'offline/index.js',
	'@oarkflow/lithe/i18n': 'i18n/index.js',
	'@oarkflow/lithe/head': 'head/index.js',
	'@oarkflow/lithe/animation': 'animation/index.js',
	'@oarkflow/lithe/collection': 'collection/index.js',
	'@oarkflow/lithe/virtual': 'virtual/index.js',
	'@oarkflow/lithe/permissions': 'permissions/index.js',
	'@oarkflow/lithe/observability': 'observability/index.js',
	'@oarkflow/lithe/devtools': 'devtools/index.js',
	'@oarkflow/lithe/testing': 'testing/index.js',
	'@oarkflow/lithe/style': 'style/index.js',
	'@oarkflow/lithe/image': 'image/index.js',
	'@oarkflow/lithe/sync': 'sync/index.js',
	'@oarkflow/lithe/ui': 'ui/index.js',
	'@oarkflow/lithe/grid': 'grid/index.js',
	'@oarkflow/lithe/app': 'app/index.js',
	'@oarkflow/lithe/interop': 'interop/index.js'
};

const directExports = {
	'@oarkflow/lithe/signals': {
		signal: 'core/reactive.js', computed: 'core/reactive.js', effect: 'core/reactive.js',
		batch: 'core/reactive.js', untrack: 'core/reactive.js', state: 'core/reactive.js',
		watch: 'core/reactive.js', isSignal: 'core/reactive.js', unwrap: 'core/reactive.js',
		schedule: 'core/scheduler.js', scheduler: 'core/scheduler.js',
		transition: 'core/scheduler.js', flushSync: 'core/scheduler.js'
	},
	'@oarkflow/lithe/core': {
		signal: 'core/reactive.js', computed: 'core/reactive.js', effect: 'core/reactive.js',
		batch: 'core/reactive.js', untrack: 'core/reactive.js', state: 'core/reactive.js',
		watch: 'core/reactive.js', isSignal: 'core/reactive.js', unwrap: 'core/reactive.js',
		onMutation: 'core/reactive-debug.js', inspectReactiveGraph: 'core/reactive-debug.js',
		serializeSignals: 'core/reactive-resume.js', restoreSignals: 'core/reactive-resume.js',
		installSignalSnapshot: 'core/reactive-resume.js', pendingSignals: 'core/reactive-resume.js',
		getNamedSignal: 'core/reactive-resume.js',
		schedule: 'core/scheduler.js', scheduler: 'core/scheduler.js', transition: 'core/scheduler.js',
		adaptiveSchedule: 'core/adaptive.js', deviceProfile: 'core/adaptive.js',
		adaptivePriority: 'core/adaptive.js', batteryProfile: 'core/adaptive.js',
		initBatteryAdaptation: 'core/adaptive.js', prefetchBudget: 'core/adaptive.js',
		createAdaptiveScheduler: 'core/adaptive.js',
		createScope: 'core/owner.js', onCleanup: 'core/owner.js', onMount: 'core/owner.js',
		createContext: 'core/owner.js', useContext: 'core/owner.js', getOwner: 'core/owner.js',
		withOwner: 'core/owner.js', disposeOwner: 'core/owner.js',
		createStore: 'core/store.js', defineStore: 'core/store.js', createContextStore: 'core/store.js',
		persist: 'core/store.js', history: 'core/store.js', devtools: 'core/store.js', produce: 'core/store.js'
	},
	'@oarkflow/lithe/dom': {
		h: 'dom/vnode.js', Fragment: 'dom/vnode.js', isVNode: 'dom/vnode.js',
		mount: 'dom/dom.js', dynamic: 'dom/dom.js', trustedHTML: 'dom/dom.js',
		staticTemplate: 'dom/dom.js', compiledTemplate: 'dom/dom.js', compiledElement: 'dom/dom.js',
		createElement: 'dom/dom.js', configureTrustedTypes: 'dom/dom.js',
		Show: 'dom/control.js', For: 'dom/control.js', Index: 'dom/control.js',
		Switch: 'dom/control.js', Match: 'dom/control.js', Dynamic: 'dom/control.js',
		Portal: 'dom/control.js', Island: 'dom/control.js', Await: 'dom/control.js',
		lazy: 'dom/control.js', lazyEvent: 'dom/control.js',
		hydrate: 'dom/hydrate.js',
		eventSymbol: 'dom/event-symbol.js', capturedEventSymbol: 'dom/event-symbol.js',
		resumeDocument: 'dom/resume.js', serializeResumeState: 'dom/resume.js'
	},
	'@oarkflow/lithe/forms': {
		createForm: 'forms/form.js', formDataToObject: 'forms/form.js',
		getPath: 'forms/form.js', setPath: 'forms/form.js',
		AutoForm: 'forms/auto.js',
		string: 'forms/schema.js', number: 'forms/schema.js', boolean: 'forms/schema.js',
		email: 'forms/schema.js', url: 'forms/schema.js', object: 'forms/schema.js',
		array: 'forms/schema.js', union: 'forms/schema.js', date: 'forms/schema.js',
		literal: 'forms/schema.js', enumOf: 'forms/schema.js',
		toJSONSchema: 'forms/emit.js', toOpenAPI: 'forms/emit.js',
		createAdvancedForm: 'forms/advanced.js'
	},
	'@oarkflow/lithe/router': {
		createRouter: 'router/router.js', Link: 'router/router.js', group: 'router/router.js',
		prefetchPolicy: 'router/router.js',
		Outlet: 'router/utils.js', defineRoutes: 'router/utils.js', routePath: 'router/utils.js',
		routeManifest: 'router/utils.js', sharedTransition: 'router/utils.js'
	},
	'@oarkflow/lithe/collection': { collection: 'collection/collection.js' },
	'@oarkflow/lithe/i18n': { createI18n: 'i18n/i18n.js' },
	'@oarkflow/lithe/style': { css: 'style/style.js', defineTheme: 'style/style.js', collectedCSS: 'style/style.js' },
	'@oarkflow/lithe/data': {
		query: 'data/query.js', queryClient: 'data/query.js', QueryClient: 'data/query.js',
		mutation: 'data/query.js', resource: 'data/query.js',
		infiniteQuery: 'data/query.js', cursorQuery: 'data/query.js'
	},
	'@oarkflow/lithe/worker': { worker: 'worker/worker.js', sharedWorker: 'worker/worker.js' },
	'@oarkflow/lithe/offline': {
		createNetworkState: 'offline/offline.js', registerServiceWorker: 'offline/offline.js',
		createIndexedDBStorage: 'offline/storage.js', createPersistentMutationQueue: 'offline/storage.js'
	},
	'@oarkflow/lithe/ui': {
		Dialog: 'ui/primitives.js', Tabs: 'ui/primitives.js', Menu: 'ui/primitives.js',
		Listbox: 'ui/primitives.js', Combobox: 'ui/primitives.js', Tooltip: 'ui/primitives.js',
		Tree: 'ui/primitives.js', CommandPalette: 'ui/primitives.js'
	},
};

export function rewriteBareImports(code, prefix = '/__lithe/') {
	code = code.replace(/import\s*\{([^}]+)\}\s*from\s*(['"])(@oarkflow\/lithe(?:\/[\w-]+)?)\2\s*;?/g, (full, body, q, spec) => {
		const map = directExports[spec];
		if (!map) return full;

		const groups = new Map();
		const fallback = [];
		for (const part of body.split(',').map(x => x.trim()).filter(Boolean)) {
			const [exported, local] = part.split(/\s+as\s+/).map(x => x.trim());
			const target = map[exported];
			if (!target) {
				fallback.push(part);
				continue;
			}
			if (!groups.has(target)) groups.set(target, []);
			groups.get(target).push(local && local !== exported ? `${exported} as ${local}` : exported);
		}

		const lines = [...groups].map(([target, names]) =>
			`import { ${names.join(', ')} } from ${JSON.stringify(prefix + target)};`
		);
		if (fallback.length) {
			const target = aliases[spec];
			lines.push(`import { ${fallback.join(', ')} } from ${JSON.stringify(prefix + target)};`);
		}
		return lines.join('\n');
	});

	return code.replace(/((?:import|export)\s+(?:[^'";]+?\s+from\s+)?|import\s*\()(['"])(@oarkflow\/lithe(?:\/[\w-]+)?)\2/g, (m, lead, q, spec) => {
		const target = aliases[spec];
		return target ? `${lead}${q}${prefix}${target}${q}` : m;
	});
}

export function rewriteLocalJSX(code) {
	return code.replace(/((?:from\s+|import\s*\()(['"])([^'"]+))\.(?:jsx|tsx|ts)(['"])/g, '$1.js$4');
}

export async function loadProjectAliases(projectRoot: string): Promise<Record<string, string>> {
	const customAliases: Record<string, string> = {
		'@': 'src',
		'~': 'src',
		'@components': 'src/components',
		'@views': 'src/views',
		'@context': 'src/context',
		'@utils': 'src/utils',
		'@store': 'src/store',
		'@stores': 'src/stores',
		'@services': 'src/services',
		'@hooks': 'src/hooks',
		'@lib': 'src/lib',
		'@assets': 'src/assets'
	};

	try {
		const configPath = path.join(projectRoot, 'lithe.config.json');
		if (await exists(configPath)) {
			const config = JSON.parse(await fs.readFile(configPath, 'utf8'));
			const aliasCfg = config.resolve?.alias || config.alias;
			if (aliasCfg) {
				for (const [key, val] of Object.entries(aliasCfg)) {
					const cleanKey = key.replace(/\/\*$/, '');
					const cleanVal = String(val).replace(/\/\*$/, '').replace(/^\.\//, '');
					customAliases[cleanKey] = cleanVal;
				}
			}
		}
	} catch { }

	for (const tsConfigName of ['tsconfig.json', 'jsconfig.json']) {
		try {
			const tsPath = path.join(projectRoot, tsConfigName);
			if (await exists(tsPath)) {
				const raw = await fs.readFile(tsPath, 'utf8');
				const json = JSON.parse(raw.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, ''));
				const paths = json.compilerOptions?.paths;
				if (paths) {
					for (const [key, valList] of Object.entries(paths)) {
						const cleanKey = key.replace(/\/\*$/, '');
						const val = Array.isArray(valList) ? valList[0] : valList;
						const cleanVal = String(val).replace(/\/\*$/, '').replace(/^\.\//, '');
						customAliases[cleanKey] = cleanVal;
					}
				}
			}
		} catch { }
	}

	return customAliases;
}

export function rewritePathAliases(code: string, aliasMap: Record<string, string> = { '@': 'src', '~': 'src' }): string {
	return code.replace(/((?:import|export)\s+(?:[^'";]+?\s+from\s+)?|import\s*\()\s*(['"])([^'"]+)\2/g, (full, lead, quote, spec) => {
		for (const [aliasKey, targetDir] of Object.entries(aliasMap)) {
			if (spec === aliasKey) {
				const resolved = '/' + targetDir.replace(/^\/+/, '');
				return `${lead}${quote}${resolved}${quote}`;
			}
			if (spec.startsWith(aliasKey + '/')) {
				const remainder = spec.slice(aliasKey.length + 1);
				const resolved = '/' + path.posix.join(targetDir.replace(/^\/+/, ''), remainder);
				return `${lead}${quote}${resolved}${quote}`;
			}
		}
		return full;
	});
}

export function parseByteSize(value: unknown): number {
	if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
	if (!value) return 0;
	const m = String(value).trim().match(/^(\d+(?:\.\d+)?)\s*(b|bytes?|kb|k|kib|mb|m|mib|gb|g|gib)?$/i);
	if (!m) return Number(value) || 0;
	const num = Number(m[1]);
	const unit = (m[2] || 'b').toLowerCase();
	if (unit.startsWith('k')) return Math.round(num * 1024);
	if (unit.startsWith('m')) return Math.round(num * 1024 * 1024);
	if (unit.startsWith('g')) return Math.round(num * 1024 * 1024 * 1024);
	return Math.round(num);
}

export function formatBytes(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes} bytes`;
	const units = ['KB', 'MB', 'GB', 'TB'];
	let val = bytes / 1024;
	let unitIndex = 0;
	while (val >= 1024 && unitIndex < units.length - 1) {
		val /= 1024;
		unitIndex++;
	}
	return `${Number(val.toFixed(2))} ${units[unitIndex]}`;
}
