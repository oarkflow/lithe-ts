function skipQuoted(code, i) {
	const q = code[i++];
	while (i < code.length) {
		if (code[i] === '\\') {
			i += 2;
			continue;
		}
		if (code[i] === q) return i + 1;
		i++;
	}
	return i;
}

// Consumes a balanced `{ ... }` body whose opening brace has already been
// read (i points just past it); returns the index just after the matching
// closing brace, skipping over quoted/template literals so braces inside
// strings don't unbalance the count.
function skipBalanced(code, i) {
	let depth = 1;
	for (; i < code.length && depth; i++) {
		if (code[i] === '"' || code[i] === "'" || code[i] === '`') {
			i = skipQuoted(code, i) - 1;
			continue;
		}
		if (code[i] === '{') depth++;
		else if (code[i] === '}') depth--;
	}
	return i;
}

// Matches an `if ( <condition> ) {` header starting at i (i must point at
// the 'i' of 'if'). Returns the index just past the opening '{', or null if
// this isn't a brace-bodied if-statement at this position (e.g. `if (x) y;`
// with no block, or not an if at all). Braces/parens inside the condition
// (arrow function bodies, object literals) are matched, not just scanned for
// the first `)`.
function matchIfBlockHeader(code, i) {
	if (!code.startsWith('if', i) || /[A-Za-z0-9_$]/.test(code[i + 2] || '')) return null;
	let p = i + 2;
	while (/\s/.test(code[p])) p++;
	if (code[p] !== '(') return null;
	p++;
	let depth = 1;
	for (; p < code.length && depth; p++) {
		if (code[p] === '"' || code[p] === "'" || code[p] === '`') {
			p = skipQuoted(code, p) - 1;
			continue;
		}
		if (code[p] === '(') depth++;
		else if (code[p] === ')') depth--;
	}
	while (/\s/.test(code[p])) p++;
	if (code[p] !== '{') return null;
	return p + 1;
}

export function eliminateDeadBranches(code) {
	let out = '', i = 0;
	while (i < code.length) {
		const m = code.slice(i).match(/\bif\s*\(\s*(false|true)\s*\)\s*\{/);
		if (!m) {
			out += code.slice(i);
			break;
		}
		const truth = m[1] === 'true', start = i + m.index;
		const consequentStart = start + m[0].length;
		const consequentEnd = skipBalanced(code, consequentStart);
		const consequent = code.slice(consequentStart, consequentEnd - 1);
		let q = consequentEnd;
		while (/\s/.test(code[q])) q++;
		if (code.startsWith('else', q) && !/[A-Za-z0-9_$]/.test(code[q + 4] || '')) {
			let r = q + 4;
			while (/\s/.test(code[r])) r++;
			if (code[r] === '{') {
				// if (true|false) { A } else { B } -> keep only the taken branch.
				const blockEnd = skipBalanced(code, r + 1);
				out += code.slice(i, start) + (truth ? consequent : code.slice(r + 1, blockEnd - 1));
				i = blockEnd;
				continue;
			}
			const chainHeaderEnd = matchIfBlockHeader(code, r);
			if (chainHeaderEnd !== null) {
				if (truth) {
					// The true branch is taken, so the entire trailing
					// else-if/.../else chain is dead code and must be
					// discarded in full, not just its first block, or the
					// leftover `else` is emitted with no matching `if`.
					let end = chainHeaderEnd;
					while (true) {
						end = skipBalanced(code, end);
						let e2 = end;
						while (/\s/.test(code[e2])) e2++;
						if (!(code.startsWith('else', e2) && !/[A-Za-z0-9_$]/.test(code[e2 + 4] || ''))) break;
						let e3 = e2 + 4;
						while (/\s/.test(code[e3])) e3++;
						if (code[e3] === '{') {
							end = skipBalanced(code, e3 + 1);
							break;
						}
						const nextHeaderEnd = matchIfBlockHeader(code, e3);
						if (nextHeaderEnd === null) break;
						end = nextHeaderEnd;
					}
					out += code.slice(i, start) + consequent;
					i = end;
					continue;
				}
				// The false branch is discarded; hand the "if (...) { ... }"
				// that followed "else" back to the main loop unconsumed
				// (stripping only the "else ") so a literal condition there
				// still gets simplified, and any further "else"/"else if"
				// after it is emitted normally instead of left dangling.
				out += code.slice(i, start);
				i = r;
				continue;
			}
			// A bare (non-block) `else statement;` — we can't safely find
			// where the statement ends without a full parser. Leave this
			// entire if/else construct untouched rather than risk emitting
			// a syntactically broken partial rewrite.
			out += code.slice(i, q);
			i = q;
			continue;
		}
		out += code.slice(i, start) + (truth ? consequent : '');
		i = consequentEnd;
	}
	return out;
}

const IDENT = /^[A-Za-z_$\w]+$/;
const PUNCT_MERGE = new Set([
	'++', '--', '&&', '||', '??', '?.', '**',
	'==', '===', '!=', '!==', '<=', '>=', '=>',
	'+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=',
	'<<', '>>', '>>>', '<<=', '>>=', '>>>=',
	'&&=', '||=', '??=', '//', '/*'
]);

function needsSpace(a, b) {
	if (!a || !b) return false;
	if (IDENT.test(a.at(-1)) && IDENT.test(b[0])) return true;
	if (/[0-9]/.test(a.at(-1)) && /[A-Za-z_$]/.test(b[0])) return true;
	if ((a.at(-1) === '+' && b[0] === '+') || (a.at(-1) === '-' && b[0] === '-')) return true;
	const combo = a + b;
	if (PUNCT_MERGE.has(combo) || combo.startsWith('//') || combo.startsWith('/*')) return true;
	return false;
}

const PUNCTUATORS = [
	'>>>=', '<<=', '>>=', '===', '!==', '**=', '&&=', '||=', '??=',
	'>>>', '<<', '>>', '=>', '==', '!=', '<=', '>=', '++', '--', '&&',
	'||', '??', '?.', '**', '+=', '-=', '*=', '/=', '%=', '&=', '|=',
	'^=', '...', '::', '?.', '??', '??=', '?.'
];
const RESTRICTED_LINE_TERMINATORS = new Set(['return', 'break', 'continue', 'yield', 'async', '++', '--']);
const LINE_CLOSERS = new Set(['}', ')', ']', ';', ',']);
const LINE_OPERATORS = new Set([
	'=', '=>', '+', '-', '*', '/', '%', '**', '&', '|', '^', '~', '!', '?', '?.',
	'==', '===', '!=', '!==', '<', '>', '<=', '>=', '<<', '>>', '>>>',
	'&&', '||', '??', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=',
	'&&=', '||=', '??=', '<<=', '>>=', '>>>=', '**=', 'in', 'instanceof'
]);
const ASI_CONTINUATIONS = new Set(['in', 'instanceof', 'of', 'else', 'catch', 'finally']);
const JS_KEYWORDS = new Set([
	'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete',
	'do', 'else', 'export', 'extends', 'finally', 'for', 'function', 'if', 'import', 'in',
	'instanceof', 'let', 'new', 'return', 'switch', 'throw', 'try',
	'typeof', 'var', 'void', 'while', 'with', 'yield', 'await', 'true', 'false', 'null'
]);

function readStringLike(code, i) {
	const quote = code[i];
	let j = i + 1;
	while (j < code.length) {
		if (code[j] === '\\') { j += 2; continue; }
		if (code[j] === quote) return j + 1;
		j++;
	}
	return j;
}

function readTemplate(code, i) {
	let j = i + 1;
	while (j < code.length) {
		if (code[j] === '\\') { j += 2; continue; }
		if (code[j] === '`') return j + 1;
		if (code[j] === '$' && code[j + 1] === '{') {
			j = readTemplateExpression(code, j + 2);
			continue;
		}
		j++;
	}
	return j;
}

function readRegex(code, i) {
	let j = i + 1;
	let cls = false;
	while (j < code.length) {
		if (code[j] === '\\') { j += 2; continue; }
		if (code[j] === '[') cls = true;
		else if (code[j] === ']') cls = false;
		else if (code[j] === '/' && !cls) {
			j++;
			while (/[A-Za-z]/.test(code[j] || '')) j++;
			return j;
		}
		j++;
	}
	return j;
}

function readTemplateExpression(code, i) {
	let depth = 1;
	while (i < code.length && depth) {
		const c = code[i];
		if (c === '"' || c === "'") { i = readStringLike(code, i); continue; }
		if (c === '`') { i = readTemplate(code, i); continue; }
		if (c === '/' && code[i + 1] === '/') {
			while (i < code.length && code[i] !== '\n') i++;
			continue;
		}
		if (c === '/' && code[i + 1] === '*') {
			i += 2;
			while (i < code.length && !(code[i] === '*' && code[i + 1] === '/')) i++;
			i = Math.min(code.length, i + 2);
			continue;
		}
		if (c === '/' && canStartRegex(code, i) && code[i + 1] !== '/' && code[i + 1] !== '*') {
			i = readRegex(code, i);
			continue;
		}
		if (c === '{') depth++;
		else if (c === '}' && --depth === 0) return i + 1;
		i++;
	}
	return i;
}

function canStartRegex(code, index) {
	let p = index - 1;
	while (p >= 0 && /\s/.test(code[p])) p--;
	const previous = code[p] || '';
	if (/[A-Za-z0-9_$]/.test(previous)) {
		let start = p;
		while (start >= 0 && /[A-Za-z0-9_$]/.test(code[start])) start--;
		return new Set(['return', 'throw', 'case', 'delete', 'void', 'typeof', 'instanceof', 'in', 'of', 'await', 'yield', 'else', 'do']).has(code.slice(start + 1, p + 1));
	}
	if (/[)\]}]/.test(previous) || previous === "'" || previous === '"' || previous === String.fromCharCode(96)) return false;
	if ((previous === '+' || previous === '-') && code[p - 1] === previous) return false;
	return true;
}

function tinyTokenizeJS(code) {
	const tokens = [];
	let i = 0;
	while (i < code.length) {
		const c = code[i];
		if (/\s/.test(c)) { i++; continue; }
		if (c === '/' && code[i + 1] === '/') { while (i < code.length && code[i] !== '\n') i++; continue; }
		if (c === '/' && code[i + 1] === '*') { while (i < code.length && !(code[i] === '*' && code[i + 1] === '/')) i++; i += 2; continue; }
		if (c === '/' && canStartRegex(code, i) && code[i + 1] !== '/' && code[i + 1] !== '*') {
			const end = readRegex(code, i);
			tokens.push({ value: code.slice(i, end), start: i, end });
			i = end;
			continue;
		}
		const start = i;
		if (c === '"' || c === "'") { i = readStringLike(code, i); tokens.push({ value: code.slice(start, i), start, end: i }); continue; }
		if (c === '`') { i = readTemplate(code, i); tokens.push({ value: code.slice(start, i), start, end: i }); continue; }
		if (/[A-Za-z_$]/.test(c)) { i++; while (/[A-Za-z0-9_$]/.test(code[i] || '')) i++; tokens.push({ value: code.slice(start, i), start, end: i }); continue; }
		if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(code[i + 1] || ''))) {
			let j = i + 1;
			while (/[0-9A-Fa-fxXoObBeEn_]/.test(code[j] || '')) j++;
			if (code[j] === '.' && /[0-9]/.test(code[j + 1] || '')) {
				let k = j + 1;
				while (/[0-9]/.test(code[k] || '')) k++;
				i = k;
				tokens.push({ value: code.slice(start, i), start, end: i });
				continue;
			}
			i = j;
			tokens.push({ value: code.slice(start, i), start, end: i });
			continue;
		}
		let punct = null;
		for (const candidate of PUNCTUATORS) {
			if (code.startsWith(candidate, i)) { punct = candidate; break; }
		}
		if (punct) { i += punct.length; tokens.push({ value: punct, start, end: i }); continue; }
		if (c) { i++; tokens.push({ value: c, start, end: i }); }
	}
	return tokens;
}

export function minifyJS(code) {
	const tokens = tinyTokenizeJS(code);
	if (!tokens.length) return '';
	let out = '', prev = null;
	for (const token of tokens) {
		if (prev) {
			const gap = code.slice(prev.end, token.start);
			const lineBreak = /[\r\n]/.test(gap);
			if (lineBreak && !canRemoveLineBreak(prev.value, token.value)) {
				if (needsASISemicolon(prev.value, token.value)) out += ';';
				else out += '\n';
			} else if (needsSpace(prev.value, token.value)) out += ' ';
		}
		out += token.value;
		prev = token;
	}
	return out.trim() + '\n';
}

function canRemoveLineBreak(previous, next) {
	// Closing delimiters also terminate restricted statements with no value or
	// label, and terminate postfix expressions without changing their parse.
	if (LINE_CLOSERS.has(next)) return true;
	// Do not cross JavaScript's restricted productions or postfix/prefix
	// boundaries; in these positions the line terminator changes the parse.
	if (RESTRICTED_LINE_TERMINATORS.has(previous)) return false;
	if (next === '++' || next === '--') return false;
	if (LINE_OPERATORS.has(previous) || LINE_OPERATORS.has(next)) return true;

	// These delimiters prove the break is formatting: a statement separator,
	// an open argument/body/list, or a closing delimiter. For other pairs we
	// retain the original line terminator because it may be required by ASI.
	if ([';', '{', '(', '[', ',', ':'].includes(previous)) return true;
	if (['{', '(', '[', '.', '?.'].includes(next)) return true;
	if (previous === '}' && ['else', 'catch', 'finally'].includes(next)) return true;
	return false;
}

function needsASISemicolon(previous, next) {
	if (RESTRICTED_LINE_TERMINATORS.has(previous)) return false;
	if (next === '++' || next === '--') return false;
	if (!IDENT.test(next) || ASI_CONTINUATIONS.has(next)) return false;
	if (previous === ')') return false; // could be a control-statement header
	const endsExpression = IDENT.test(previous) && !JS_KEYWORDS.has(previous)
		|| /^(?:\d|['"`])/.test(previous)
		|| [']', '}'].includes(previous)
		|| previous === '++' || previous === '--';
	return endsExpression;
}
