#!/usr/bin/env -S node --experimental-strip-types
if (typeof process !== 'undefined' && typeof process.emitWarning === 'function') {
	const origEmitWarning = process.emitWarning;
	process.emitWarning = function (warning, ...args) {
		if (typeof warning === 'string' && warning.includes('stripTypeScriptTypes')) return;
		if (warning && typeof warning === 'object' && typeof warning.message === 'string' && warning.message.includes('stripTypeScriptTypes')) return;
		return origEmitWarning.apply(process, [warning, ...args]);
	};
}
import path from 'node:path';
import { devServer } from '../tools/dev-server.ts';
import { buildProject } from '../tools/build.ts';
import { checkProject } from '../tools/check.ts';
import { analyzeProject } from '../tools/analyze.ts';
import { createProject } from '../tools/create.ts';
import { prerenderProject } from '../tools/prerender.ts';
import { generateTypes } from '../tools/types.ts';
import { inspectImage } from '../tools/image.ts';
import { typecheckProject } from '../tools/typecheck.ts';
import { sourcecheck } from '../tools/sourcecheck.ts';
import { previewProject } from '../tools/preview.ts';
import { doctorProject } from '../tools/doctor.ts';
import { formatBytes } from '../tools/shared.ts';

const [command = 'help', ...args] = process.argv.slice(2);
const rest = args.filter(x => x.startsWith('--'));
const arg = args.find(x => !x.startsWith('--')) || process.cwd();
const flags = Object.fromEntries(rest.filter(x => x.startsWith('--')).map(x => { const [k, v = 'true'] = x.slice(2).split('='); return [k, v]; }));

try {
	if (command === 'dev') { const result = await devServer(arg, { port: flags.port, host: flags.host }); console.log(`Lithe dev server: ${result.url}`); }
	else if (command === 'preview' || command === 'serve') { const result = await previewProject(arg, { port: flags.port, host: flags.host, outDir: flags.out }); console.log(`Lithe preview server: ${result.url} (serving ${result.distDir})`); }
	else if (command === 'build') {
		const startTime = performance.now();
		const isTTY = Boolean(process.stdout.isTTY);
		const reportProgress = (p: { step: number; total: number; title: string; detail?: string }) => {
			const pct = Math.round((p.step / p.total) * 100);
			const msg = `[${p.step}/${p.total}] ${p.title}${p.detail ? ` (${p.detail})` : ''}`;
			if (isTTY) {
				process.stdout.write(`\r\x1b[36m⚡ [${pct}%]\x1b[0m ${msg}\x1b[K`);
			} else {
				console.log(`⚡ ${msg}`);
			}
		};
		const result = await buildProject(arg, { outDir: flags.out, bundle: flags.bundle, defaultBundle: 'chunks', onProgress: reportProgress });
		const elapsed = ((performance.now() - startTime) / 1000).toFixed(2);
		if (isTTY) process.stdout.write('\r\x1b[K');
		console.log(`✔ Built ${result.manifest.files.length} files (${formatBytes(result.manifest.bytes)}) in ${elapsed}s -> ${result.out}`);
	}
	else if (command === 'check') { const r = await checkProject(arg); for (const i of r.issues) console.log(`[${i.severity.toUpperCase()}] ${i.code} ${i.file}: ${i.message}`); console.log(`${r.files} files checked; ${r.issues.length} issue(s).`); if (!r.ok) process.exitCode = 1; }
	else if (command === 'analyze') { const r = await analyzeProject(arg); console.table(r.files.slice(0, 25).map(({ file, size, gzip }) => ({ file, size, gzip }))); console.log(`Total: ${formatBytes(r.total)}; gzip: ${formatBytes(r.gzip)}`); if (r.manifest?.initialJSGzip != null) console.log(`Initial JS: ${formatBytes(r.manifest.initialJSBytes)}; gzip: ${formatBytes(r.manifest.initialJSGzip)}`); }

	else if (command === 'create') { console.log(`Created ${await createProject(arg)}`); }
	else if (command === 'prerender') { const r = await prerenderProject(arg, { outDir: flags.out, config: flags.config }); console.log(`Prerendered ${r.routes.length} route(s) -> ${r.out}`); }
	else if (command === 'types') { const r = await generateTypes(arg, { out: flags.out }); console.log(`Generated ${r.routes.length} route and ${r.actions.length} action declaration(s) -> ${r.out}`); }
	else if (command === 'typecheck') { const r = await typecheckProject(arg); for (const i of r.issues) console.log(`[${i.severity.toUpperCase()}] ${i.code} ${i.file}: ${i.message}`); console.log(`${r.files} TypeScript file(s) checked; ${r.issues.length} issue(s).`); if (!r.ok) process.exitCode = 1; }
	else if (command === 'sourcecheck') { const r = await sourcecheck(arg); for (const i of r.issues) console.log(`[ERROR] ${i.code} ${i.file}: ${i.message}`); console.log(`${r.files} TypeScript source file(s) checked; ${r.issues.length} issue(s).`); if (!r.ok) process.exitCode = 1; }
	else if (command === 'doctor') { const r = await doctorProject(arg, { build: flags.build !== 'false' }); for (const c of r.checks) console.log(`[${c.status.toUpperCase()}] ${c.name}: ${c.detail}`); console.log(`${r.checks.length} doctor check(s); ${r.ok ? 'healthy' : 'attention required'}.`); if (!r.ok) process.exitCode = 1; }
	else if (command === 'image') { const r = await inspectImage(path.resolve(arg)); console.log(JSON.stringify(r, null, 2)); }
	else {
		console.log(`Lithe zero-dependency CLI\n\nCommands:\n  lithe dev <project> [--port=3000]\n  lithe build <project> [--bundle=chunks|single|none]\n  lithe preview <project> [--port=4173]\n  lithe check <project>\n  lithe analyze <project>\n  lithe create <directory>
  lithe prerender <project> [--out=dist]
  lithe types <project> [--out=lithe.generated.d.ts]
  lithe typecheck <project>
  lithe sourcecheck <repository>
  lithe doctor <project> [--build=false]
  lithe image <file>`);
	}
} catch (error) { console.error(error.stack || error); process.exitCode = 1; }
