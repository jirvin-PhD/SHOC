# IJM lint.awk - flags the ImageJ macro mistakes the IJM Book of Laws documents, in
# the macro text, before anything runs.
#
#   gawk -f "IJM lint.awk" file.ijm [file.ijm ...]
#   gawk -v warn=0 -f "IJM lint.awk" ...      ERRORs only
#   gawk -v mode=rulebook -f "IJM lint.awk" "IJM Book of Laws.md"
#       checks the rulebook itself: every entry the "Most common mistakes" list
#       points to is a heading, and the "Index by built-in" is current. It
#       prints the index as it should read; paste it over the old one.
#
# One line per finding: file:line: ERROR|WARN rule: message (rulebook entry).
# Exits 1 if any ERROR was printed, 0 otherwise.
#
# ERROR: the line aborts, hangs or gives a wrong value, by a [TESTED] entry.
# WARN:  the line is legal but is the shape a documented mistake takes; read it.
#
# A line carrying the comment "ijm-lint: ok" is not reported. Use it only where
# the construct is deliberate, and say why on the same line.
#
# It reads each macro file on its own, as the interpreter does. It types a
# value only where the text says so (a literal, a built-in, a function whose
# every return is plainly one type), so it misses what it cannot type; it
# does not prove a macro clean. Measured on ImageJ 1.54p: the built-in names
# below are ij.macro.MacroConstants of that build.

BEGIN {
	if (warn == "") warn = 1
	nerr = 0; nwarn = 0
	split("Array Color Dialog Ext File Fit IJ Image List Math NaN Overlay PI Plot Property Roi RoiManager Stack String Table abs acos asin atan atan2 autoUpdate beep bitDepth break calibrate call changeValues charAt charCodeAt close continue cos d2s debug do doCommand doWand drawLine drawOval drawRect drawString dump else endsWith eval exec exit exp false fill fillOval fillRect floodFill floor for fromCharCode function getArgument getBoolean getBoundingRect getCursorLoc getDateAndTime getDimensions getDir getDirectory getDisplayedArea getFileList getFontList getHeight getHistogram getImageID getImageInfo getInfo getLine getList getLocationAndSize getLut getMetadata getMinAndMax getNumber getPixel getPixelSize getProfile getRawStatistics getResult getResultLabel getResultString getResultsCount getSelectionBounds getSelectionCoordinates getSliceNumber getStatistics getString getStringWidth getThreshold getTime getTitle getValue getVersion getVoxelSize getWidth getZoom if imageCalculator indexOf invert is isActive isKeyDown isNaN isOpen lastIndexOf lengthOf lineTo log macro makeArrow makeEllipse makeLine makeOval makePoint makePolygon makeRectangle makeRotatedRectangle makeSelection makeText matches maxOf minOf moveTo nImages nResults nSlices newArray newImage newMenu open parseFloat parseInt pow print putPixel random rename replace requires reset resetMinAndMax resetThreshold restorePreviousTool restoreSettings return roiManager round run runMacro save saveAs saveSettings screenHeight screenWidth selectImage selectWindow selectionContains selectionName selectionType setAutoThreshold setBackgroundColor setBatchMode setColor setFont setForegroundColor setJustification setKeyDown setLineWidth setLocation setLut setMetadata setMinAndMax setOption setPasteMode setPixel setRGBWeights setResult setSelectionLocation setSelectionName setSlice setThreshold setTool setVoxelSize setZCoordinate setupUndo showMessage showMessageWithCancel showProgress showStatus showText sin snapshot split sqrt startsWith substring tan toBinary toHex toLowerCase toScaled toString toUnscaled toUpperCase toolID trim true updateDisplay updateResults var wait waitForUser while write", a, " ")
	for (i in a) BUILTIN[a[i]] = 1
	split("if else for while do function return var macro break continue true false NaN PI", a, " ")
	for (i in a) KEYWORD[a[i]] = 1
	# Built-ins that return a number, for typing a leading operand.
	split("nImages nResults nSlices getTime lengthOf parseInt parseFloat round floor abs pow sqrt exp log sin cos tan atan atan2 asin acos maxOf minOf getWidth getHeight getValue getResult getPixel random bitDepth getImageID getSliceNumber indexOf lastIndexOf getNumber getStringWidth charCodeAt getZoom screenWidth screenHeight selectionType toolID roiManager isNaN isOpen isActive getBoolean is getResultsCount", a, " ")
	for (i in a) NUMERIC[a[i]] = 1
	# Built-ins that return a string, for typing a function's return.
	split("d2s substring replace toLowerCase toUpperCase getTitle getInfo getDirectory getDir getArgument call eval getResultString getResultLabel getString fromCharCode toHex toBinary trim toString getMetadata getImageInfo getVersion exec selectionName String File.getName File.getNameWithoutExtension File.getDirectory File.directory File.name File.nameWithoutExtension File.openAsString File.openAsRawString File.lastModified File.dateLastModified Property.get List.get Dialog.getString Dialog.getChoice Dialog.getRadioButton Table.getString Table.title Roi.getName IJ.pad String.trim String.pad String.format String.join", a, " ")
	for (i in a) STRINGFN[a[i]] = 1
	# Built-ins that return an array.
	split("newArray split getFileList getList Array.concat Array.copy Array.slice Array.trim Array.reverse Array.sort Array.getSequence Array.resample Array.rankPositions Array.deleteValue Array.deleteIndex Array.fill Array.filter Array.getVertexAngles Array.rotate String.split Table.getColumn", a, " ")
	for (i in a) ARRAYFN[a[i]] = 1
	# Built-ins that write into their arguments: every bare name inside is assigned.
	# Every Ext. call (a plugin's macro extensions) is treated the same way.
	split("getHistogram getRawStatistics getStatistics getDimensions getPixelSize getThreshold getSelectionBounds getLut getMinAndMax getSelectionCoordinates getLine getCursorLoc getDateAndTime getVoxelSize getLocationAndSize getDisplayedArea getBoundingRect Stack.getDimensions Stack.getPosition Stack.getUnits Stack.getStatistics Stack.getDisplayMode Stack.getActiveChannels Stack.getFrameRate Stack.getFrameInterval List.toArrays Array.getStatistics Roi.getBounds Roi.getFloatBounds Roi.getCoordinates Roi.getFloatCoordinates Roi.getStrokeColor Roi.getFillColor Roi.getPosition Roi.getSplineAnchors Roi.getFeretPoints Overlay.getBounds Fit.getEquation Color.toArray", a, " ")
	for (i in a) OUTARGS[a[i]] = 1
	# Readers that take a whole string expression, so a number-led "+" concatenates.
	split("print List.set", a, " ")
	for (i in a) STRREADER[a[i]] = 1
}

function report(sev, line, rule, msg) {
	if (OKLINE[line]) return
	if (sev == "WARN" && !warn) return
	if (seen[FNAME, line, rule]++) return
	printf "%s:%d: %s %s: %s\n", FNAME, line, sev, rule, msg
	if (sev == "ERROR") nerr++; else nwarn++
}

mode == "rulebook" { rulebookline(); next }

{ L[FNR] = $0; if (index($0, "ijm-lint: ok")) OKLINE[FNR] = 1 }

ENDFILE { if (mode == "rulebook") rulebookend(); else lintfile() }

function lintfile() {
	FNAME = FILENAME; NL = FNR
	tokenize()
	collect()
	type_string_arrays()
	type_functions()
	rules()
	delete L; delete OKLINE; delete T; delete TL; delete TY; delete TS
	delete FN; delete FNS; delete FNE; delete PARAM; delete LOCAL; delete ELEMW; delete OWNFN
	delete VARG; delete TOP; delete ANY; delete KIND; delete VKIND; delete OWNER; delete MATCH
	delete NUMVAR; delete STRVAR; delete SEENASSIGN; delete WARNEDLOCAL; delete UNDEF; delete seen; delete WARNEDVAR; delete SA; COMMENTS = ""
}

END { exit (nerr > 0) }

# ---------------------------------------------------------------- tokens
# T[k] text, TY[k] id|num|str|op, TL[k] line, TS[k] a string's contents.
function tokenize(    ln, s, n, i, c, d, inblock, opened, j, q, buf, m) {
	NT = 0; inblock = 0
	for (ln = 1; ln <= NL; ln++) {
		s = L[ln]; n = length(s); i = 1
		if (inblock && s ~ /^function [A-Za-z_][A-Za-z0-9_]*[ \t]*\(/) report("ERROR", ln, "swallowed-function", "this function lies inside a comment opened on line " opened ": its end is missing or split, as in `* /` (The parser, A comment with a broken end swallows the code after it)")
		while (i <= n) {
			c = substr(s, i, 1); d = substr(s, i, 2)
			if (inblock) { if (d == "*/") { inblock = 0; i += 2 } else { COMMENTS = COMMENTS c; i++ } continue }
			if (d == "/*") { inblock = 1; opened = ln; i += 2; continue }
			if (d == "//") { COMMENTS = COMMENTS " " substr(s, i); break }
			if (c ~ /[ \t\r]/) { i++; continue }
			if (c == "\"" || c == "'") {
				q = c; buf = ""; j = i + 1
				while (j <= n && substr(s, j, 1) != q) {
					if (substr(s, j, 1) == "\\") { buf = buf substr(s, j, 2); j += 2 } else { buf = buf substr(s, j, 1); j++ }
				}
				if (j > n) report("ERROR", ln, "raw-line-break", "a string literal runs off the end of its line; it loads, and fails when the statement runs (The parser, A raw line break inside a string literal)")
				add("str", "\"", ln); TS[NT] = buf; i = j + 1; continue
			}
			if (c ~ /[A-Za-z_]/) {
				match(substr(s, i), /^[A-Za-z_][A-Za-z0-9_]*/)
				add("id", substr(s, i, RLENGTH), ln); i += RLENGTH; continue
			}
			if (c ~ /[0-9]/ || (c == "." && substr(s, i + 1, 1) ~ /[0-9]/)) {
				if (match(substr(s, i), /^0[xX][0-9A-Fa-f]+/) || match(substr(s, i), /^[0-9]*\.?[0-9]+([eE][-+]?[0-9]+)?/) || match(substr(s, i), /^[0-9]+\.?/))
					{ add("num", substr(s, i, RLENGTH), ln); i += RLENGTH; continue }
			}
			m = substr(s, i, 3)
			if (m == ">>>") { add("op", m, ln); i += 3; continue }
			if (d ~ /^(==|!=|<=|>=|&&|\|\||\+\+|--|\+=|-=|\*=|\/=|<<|>>)$/) { add("op", d, ln); i += 2; continue }
			add("op", c, ln); i++
		}
	}
	if (inblock) report("ERROR", opened, "swallowed-function", "this comment never ends, so the rest of the file is in it (The parser, A comment with a broken end swallows the code after it)")
	add("op", "<EOF>", NL)
}
function add(ty, tx, ln) { NT++; TY[NT] = ty; T[NT] = tx; TL[NT] = ln }

function isassignop(x) { return x == "=" || x == "+=" || x == "-=" || x == "*=" || x == "/=" }
function iscompare(x) { return x == "==" || x == "!=" || x == "<" || x == ">" || x == "<=" || x == ">=" }

# Pair every bracket: MATCH[open] = close and MATCH[close] = open.
function pair_brackets(    k, sp, st) {
	sp = 0
	for (k = 1; k <= NT; k++) {
		if (TY[k] != "op") continue
		if (T[k] == "(" || T[k] == "[" || T[k] == "{") st[++sp] = k
		else if (T[k] == ")" || T[k] == "]" || T[k] == "}") { if (sp > 0) { MATCH[st[sp]] = k; MATCH[k] = st[sp]; sp-- } }
	}
}

# The dotted name a call token sits at the end of: "Overlay.addSelection".
function dotted(k,    nm) {
	nm = T[k]
	while (k > 2 && T[k - 1] == "." && TY[k - 2] == "id") { nm = T[k - 2] "." nm; k -= 2 }
	return nm
}
function isdotted(k) { return k > 1 && T[k - 1] == "." }
function iscall(k) { return TY[k] == "id" && T[k + 1] == "(" && !KEYWORD[T[k]] }

# ---------------------------------------------------------------- declarations
function collect(    k, f, e, p, nm, cl, j, depth, x) {
	pair_brackets()
	for (k = 1; k <= NT; k++) if (T[k] == "function" && TY[k + 1] == "id" && T[k + 2] == "(") OWNFN[T[k + 1]] = 1
	for (k = 1; k <= NT; k++) {
		if (T[k] == "function" && TY[k + 1] == "id" && T[k + 2] == "(") {
			f = T[k + 1]; cl = MATCH[k + 2]
			FN[f] = 0; p = 0
			for (j = k + 3; j < cl; j++) if (TY[j] == "id") { p++; PARAM[f, T[j]] = 1; ANY[T[j]] = 1; namecheck(j, "parameter") }
			FN[f] = p
			namecheck(k + 1, "function")
			if (T[cl + 1] == "{") { FNS[f] = cl + 1; FNE[f] = MATCH[cl + 1]; for (j = cl + 1; j <= FNE[f]; j++) OWNER[j] = f }
		}
	}
	for (k = 1; k <= NT; k++) {
		f = OWNER[k]
		if (T[k] == "var" && f == "") {
			for (j = k + 1; j <= NT && T[j] != ";"; j++) {
				if (TY[j] == "id" && (T[j - 1] == "var" || T[j - 1] == ",")) { VARG[T[j]] = 1; ANY[T[j]] = 1; namecheck(j, "variable") }
				if (T[j] == "(" || T[j] == "[") j = MATCH[j]
			}
			continue
		}
		if (TY[k] == "id" && (OUTARGS[dotted(k)] || index(dotted(k), "Ext.") == 1) && T[k + 1] == "(") {
			for (j = k + 2; j < MATCH[k + 1]; j++)
				if (TY[j] == "id" && !isdotted(j) && T[j + 1] != "(" && T[j + 1] != "[" && (T[j - 1] == "(" || T[j - 1] == ",")) assign(OWNER[j], T[j], j, 0)
		}
		if (TY[k] != "id" || isdotted(k) || KEYWORD[T[k]]) continue
		nm = T[k]; x = k + 1
		if (T[x] == "[") x = MATCH[x] + 1
		if (isassignop(T[x]) || T[x] == "++" || T[x] == "--" || T[k - 1] == "++" || T[k - 1] == "--") {
			assign(f, nm, k, (T[k + 1] == "["))
			if (T[x] == "=" && T[k + 1] != "[") typevar(f, nm, x + 1)
		}
	}
}
# SA[f, nm] is 1 for an array plainly of strings: every whole assignment of nm
# in that scope is split(), getFileList() or newArray() of string literals
# alone, and every element write a string literal. Anything else makes it 0.
function type_string_arrays(    k, f, nm, r, kd, j, x, ok) {
	for (k = 1; k <= NT; k++) {
		if (TY[k] != "id" || isdotted(k) || KEYWORD[T[k]]) continue
		f = OWNER[k]; nm = T[k]
		if (T[k + 1] == "=") {
			r = k + 2; kd = 0
			if ((T[r] == "split" || T[r] == "getFileList") && T[r + 1] == "(" && T[MATCH[r + 1] + 1] == ";") kd = 1
			if (T[r] == "newArray" && T[r + 1] == "(" && MATCH[r + 1] > r + 2 && T[MATCH[r + 1] + 1] == ";") {
				ok = 1
				for (j = r + 2; j < MATCH[r + 1]; j++) {
					if ((j - r) % 2 == 0) { if (TY[j] != "str") ok = 0 }
					else if (T[j] != ",") ok = 0
				}
				kd = ok
			}
			if (!((f, nm) in SA)) SA[f, nm] = kd
			else if (SA[f, nm] != kd) SA[f, nm] = 0
		} else if (T[k + 1] == "[") {
			x = MATCH[k + 1] + 1
			if ((isassignop(T[x]) || T[x] == "++" || T[x] == "--") && !(T[x] == "=" && TY[x + 1] == "str")) SA[f, nm] = 0
		}
	}
}
# Inside function f, a name f never assigns is the main code's or the global's.
function strarr(f, nm) {
	if (f != "" && PARAM[f, nm]) return 0
	if ((f, nm) in SA) return SA[f, nm]
	if (f != "" && (("", nm) in SA)) return SA["", nm]
	return 0
}
# The first token of a statement.
function stmtstart(k,    p, o) {
	if (k == 1) return 1
	p = T[k - 1]
	if (p == ";" || p == "{" || p == "}" || p == "else") return 1
	if (p == ")") { o = T[MATCH[k - 1] - 1]; if (o == "if" || o == "while" || o == "for") return 1 }
	return 0
}
function assign(f, nm, k, elem) {
	ANY[nm] = 1
	if (!(nm in SEENASSIGN)) namecheck(k, "variable")
	SEENASSIGN[nm] = 1
	if (f == "") { TOP[nm] = 1; return }
	if (elem) { if (!((f, nm) in ELEMW)) ELEMW[f, nm] = k }
	else LOCAL[f, nm] = 1
}
# A name the language owns, or the file's own function, resolves to that, whatever it was meant as.
function namecheck(k, what) {
	if (BUILTIN[T[k]] && !KEYWORD[T[k]])
		report("ERROR", TL[k], "builtin-name", "the " what " `" T[k] "` is a built-in's name; the token resolves to the built-in and the error names neither (The parser, A built-in's name is not available)")
	if (what != "function" && (T[k] in OWNFN))
		report("ERROR", TL[k], "own-function-name", "the " what " `" T[k] "` is the name of a function this file defines; the token resolves to the function, `'(' expected` (The parser, A function's name is not available for a variable)")
}

# The kind a value expression starts with: N number, S string, A array, "" unknown.
function leadkind(f, k,    nm, e) {
	if (TY[k] == "num") return "N"
	if (TY[k] == "str") return "S"
	if (T[k] == "-" && TY[k + 1] == "num") return "N"
	if (TY[k] != "id") return ""
	nm = dotted(k)
	# A dotted built-in (File.openAsString) is named from its first part on.
	if (T[k + 1] == "." && TY[k + 2] == "id") {
		nm = dotted_at(k)
		e = k
		while (T[e + 1] == "." && TY[e + 2] == "id") e += 2
		if (T[e + 1] == "(") {
			if (ARRAYFN[nm]) return "A"
			if (STRINGFN[nm]) return "S"
			if (NUMERIC[nm] || nm ~ /^Math\./) return "N"
			return ""
		}
	}
	if (T[k + 1] == "(") {
		if (ARRAYFN[nm]) return "A"
		if (STRINGFN[nm]) return "S"
		if (NUMERIC[nm] || nm ~ /^Math\./) return "N"
		if (nm in KIND) return KIND[nm]
		return ""
	}
	if (nm == "nImages" || nm == "nResults" || nm == "nSlices") return "N"
	if (T[k + 1] == "." && T[k + 2] == "length") return "N"
	if (T[k + 1] == "[" ) return ""
	if ((f, nm) in VKIND) return VKIND[f, nm]
	return ""
}
# Record a variable's kind from its assignments; any disagreement makes it unknown.
function typevar(f, nm, k,    kd) {
	kd = leadkind(f, k)
	if (kd == "N") { kd2 = after_operand(k); if (T[kd2] == "+" && TY[kd2 + 1] == "str") kd = "" }
	if ((f, nm) in VKIND) { if (VKIND[f, nm] != kd) VKIND[f, nm] = "" }
	else VKIND[f, nm] = kd
}

# The token after the operand starting at k: skips a call's or an index's brackets.
function after_operand(k) {
	if (T[k] == "-" && TY[k + 1] == "num") return k + 2
	if (TY[k] == "id") {
		while (T[k + 1] == "." && TY[k + 2] == "id") k += 2
		if (T[k + 1] == "(" || T[k + 1] == "[") { k = MATCH[k + 1]; while (T[k + 1] == "[") k = MATCH[k + 1]; return k + 1 }
		if (T[k + 1] == "." && T[k + 2] == "length") return k + 3
		return k + 1
	}
	if (T[k] == "(") return MATCH[k] + 1
	return k + 1
}

# A function's return kind, when every return agrees; A for arrays.
function type_functions(    pass, f, k, kd, all, changed) {
	for (pass = 1; pass <= 4; pass++) {
		# Variable kinds can depend on function kinds; recompute both.
		delete VKIND
		for (k = 1; k <= NT; k++) {
			if (TY[k] == "id" && !isdotted(k) && T[k + 1] == "=" && T[k - 1] != ".") typevar(OWNER[k], T[k], k + 2)
		}
		for (f in FNS) {
			all = "?"
			for (k = FNS[f]; k <= FNE[f]; k++) {
				if (T[k] != "return") continue
				if (T[k + 1] == ";") continue
				kd = leadkind(f, k + 1)
				if (kd == "N" && T[after_operand(k + 1)] == "+" && TY[after_operand(k + 1) + 1] == "str") kd = ""
				if (kd == "S" || kd == "A") { if (all == "?") all = kd; else if (all != kd) all = "" }
				else if (kd == "N") { if (all == "?") all = "N"; else if (all != "N") all = "" }
				else all = ""
			}
			if (all != "?" && all != "") KIND[f] = all
		}
	}
}

# ---------------------------------------------------------------- rules
function rules(    k, sp, st, nm, f, x, op, j, nargs, depth, left, right, ctx, kd, e, prev, inner, s, lo) {
	sp = 0
	for (k = 1; k <= NT; k++) {
		f = OWNER[k]
		# Bracket stack: what each open bracket belongs to.
		if (T[k] == "(") {
			if (k > 1 && TY[k - 1] == "id" && !KEYWORD[T[k - 1]]) {
				if (T[k - 3] == "function" || (k > 2 && T[k - 2] == "function")) st[++sp] = "def"
				else st[++sp] = "call:" dotted(k - 1)
			} else if (k > 1 && (T[k - 1] == "if" || T[k - 1] == "while" || T[k - 1] == "for")) st[++sp] = "kw"
			else st[++sp] = "group"
		} else if (T[k] == "[") st[++sp] = "index"
		else if (T[k] == ")" || T[k] == "]") { if (sp > 0) sp-- }
		inner = (sp > 0) ? st[sp] : ""

		# A comparison is read by no argument reader but the boolean one.
		if (TY[k] == "op" && iscompare(T[k]) && inner ~ /^call:/ && inner != "call:autoUpdate")
			report("ERROR", TL[k], "compare-in-argument", "a comparison inside the argument list of " substr(inner, 6) "(): `')' expected`; pass a variable or wrap it in its own parentheses (The parser, restriction 3)")

		# ++ and -- as a statement take an element only by one name or number, the ; at once.
		if (TY[k] == "id" && !isdotted(k) && !KEYWORD[T[k]] && T[k + 1] == "[" && inner == "" && stmtstart(k)) {
			e = MATCH[k + 1]
			if ((T[e + 1] == "++" || T[e + 1] == "--") && (e != k + 3 || (TY[k + 2] != "id" && TY[k + 2] != "num") || T[e + 2] != ";"))
				report("ERROR", TL[k], "element-increment", "`" T[k] "[...]" T[e + 1] "` as a statement needs one name or number as the index and the ; right after: `'=', '+=', '-=', '*=' or '/=' expected` when it runs. Write " T[k] "[...] " substr(T[e + 1], 1, 1) "= 1; (The parser, a[b[k]]++; aborts)")
		}
		if ((T[k] == "++" || T[k] == "--") && TY[k + 1] == "id" && T[k + 2] == "[" && inner == "" && stmtstart(k))
			report("ERROR", TL[k], "element-increment", "a statement cannot begin with `" T[k] "`: it aborts when it runs. Write " T[k + 1] "[...] " substr(T[k], 1, 1) "= 1; (The parser, a[b[k]]++; aborts)")

		# return a > b returns a.
		if (T[k] == "return") {
			depth = 0
			for (j = k + 1; j <= NT && !(T[j] == ";" && depth == 0) && T[j] != "}"; j++) {
				if (T[j] == "(" || T[j] == "[") { j = MATCH[j]; continue }
				if (TY[j] == "op" && (iscompare(T[j]) || T[j] == "&&" || T[j] == "||")) {
					report("ERROR", TL[j], "bare-return-compare", "`return` evaluates only its first operand: `return a > b;` returns a. Write an explicit branch (The parser, `return a > b;` returns `a`)")
					break
				}
			}
		}

		# && and || evaluate both sides: a length guard does not protect an index.
		if (T[k] == "&&" || T[k] == "||") {
			left = ""; right = ""
			for (j = k - 1; j >= 1; j--) {
				if (T[j] == ")" || T[j] == "]") { left = joined(MATCH[j], j) " " left; j = MATCH[j]; continue }
				if (T[j] == "(" || T[j] == "[" || T[j] == "&&" || T[j] == "||" || T[j] == ";" || T[j] == "{" || T[j] == "}") break
				left = T[j] " " left
			}
			for (j = k + 1; j <= NT; j++) {
				if (T[j] == "(" || T[j] == "[") { right = right " " joined(j, MATCH[j]); j = MATCH[j]; continue }
				if (T[j] == ")" || T[j] == "]" || T[j] == "&&" || T[j] == "||" || T[j] == ";" || T[j] == "{") break
				right = right " " T[j]
			}
			if (left ~ /(\. length|lengthOf|nResults|nSlices|nImages|getResultsCount|Table \. size)/ && right ~ /(\[|getResult|Table \. get|substring|charAt)/)
				report("ERROR", TL[k], "no-short-circuit", "&& and || evaluate both sides, so a bounds test does not protect the index beside it; nest the test in its own if (The parser, && and || do not short-circuit)")
		}

		# Array.fill reads its value as a number, so a string fills NaN.
		if (T[k] == "Array" && T[k + 1] == "." && T[k + 2] == "fill" && T[k + 3] == "(" && T[k + 5] == "," && TY[k + 6] == "str")
			report("ERROR", TL[k], "fill-string", "Array.fill takes a number alone, so a string fills the array with NaN; assign each element in a loop (Variables and scope, Array.fill takes a number alone)")

		# A script built in a macro string: \n ends the script's own line, so '\n' in it is a quote left open.
		if (TY[k] == "str" && index(TS[k], "'\\n'") > 0)
			report("ERROR", TL[k], "script-newline", "a \\n here is a real line break inside the script's own quotes, so the script fails and returns nothing; write \\\\n (Running a macro from a script host, eval(\"script\") returns an empty string when the script fails)")

		if (TY[k] == "id" && !isdotted(k) && !KEYWORD[T[k]]) {
			nm = T[k]
			prev = T[k - 1]
			# Calls.
			if (T[k + 1] == "(" && T[k - 1] != "function") {
				if ((nm == "ceil" || nm == "trunc") && !(nm in FN))
					report("ERROR", TL[k], "no-such-builtin", "`" nm "()` is not a built-in and aborts when it runs; use Math." nm "() (Variables and scope, ceil() is not a built-in)")
				else if (!(nm in FN) && !BUILTIN[nm]) {
					# A comment that names it marks a hook other files define, kept off this path by a flag.
					if (match(COMMENTS, "(^|[^A-Za-z0-9_])" nm "\\("))
						report("WARN", TL[k], "undefined-function", "no function `" nm "` in this file; a comment names it, so it reads as a hook: check that a flag keeps this file off the call (The parser, A call to a function no file defines)")
					else
						report("ERROR", TL[k], "undefined-function", "no function `" nm "` in this file; the call fails only when this line runs (The parser, A call to a function no file defines)")
				}
				if (nm in FN) {
					nargs = countargs(k + 1)
					if (nargs != FN[nm])
						report("ERROR", TL[k], "argument-count", "`" nm "` takes " FN[nm] " argument(s), called with " nargs "; it fails at the call, and has hung the JVM unattended (The parser, A call with the wrong number of arguments)")
				}
				if (nm == "newArray" && countargs(k + 1) == 1 && TY[k + 2] == "num" && T[k + 2] ~ /\./ && T[k + 3] == ")")
					report("ERROR", TL[k], "newarray-length", "newArray(" T[k + 2] ") is an array of LENGTH " int(T[k + 2]) ", not that value (Variables and scope, newArray(x) with one numeric argument)")
				if (nm == "call" && (prev == ";" || prev == "{" || prev == "}" || k == 1 || prev == ")" ) && T[MATCH[k + 1] + 1] == ";" && !(prev == ")" && T[MATCH[k - 1] - 1] !~ /^(if|while|for)$/))
					report("WARN", TL[k], "bare-string-call", "a string built-in as a bare statement prints its result to the Log; assign it (The parser, A string built-in as a bare statement prints its result to the Log)")
			}
			# Operand position: the first operand of an expression.
			if (prev == "=" || prev == "(" || prev == "," || prev == "return" || isassignop(prev)) {
				kd = leadkind(f, k)
				e = after_operand(k)
				op = T[e]
				ctx = (prev == "(" || prev == ",") ? inner : (prev == "return" ? "return" : "assign")
				# Restriction 1: a user call may not begin a compound assignment.
				if (isassignop(prev) && prev != "=" && (nm in FN) && T[k + 1] == "(")
					report("ERROR", TL[k], "compound-assign-call", "a user call may not begin the right of " prev ": `'=' expected`. Write n = n + f() (The parser, restriction 1)")
				# Restriction 2: a string-returning call leading an operator.
				if ((nm in FN) && T[k + 1] == "(" && KIND[nm] == "S") {
					if ((op == "+" && !(ctx ~ /^call:/ && STRREADER[substr(ctx, 6)])) || iscompare(op))
						report("ERROR", TL[k], "string-call-leads", "`" nm "()` returns a string and leads `" op "`: `Numeric return value expected`. Assign it first, or lead with \"\" (The parser, restriction 2)")
					else if (ctx == "return" && op == ";")
						report("WARN", TL[k], "return-string-call", "`return " nm "(...)` of a string has thrown `Numeric return value expected`; assign first (The parser, restriction 2)")
					else if (ctx == "call:newArray" && (op == "," || op == ")"))
						report("ERROR", TL[k], "string-call-element", "`" nm "()` returns a string and is an element of newArray(): `Numeric return value expected`. Assign it first (The parser, 2. A string-returning call may not lead an operator)")
					else if (ctx == "call:Overlay.addSelection" && (op == "," || op == ")"))
						report("ERROR", TL[k], "string-call-to-dotted", "a string-returning call passed straight to " substr(ctx, 6) "(): `')' expected`. Assign it first (The parser, restriction 5)")
				}
				# A string array element leading + in a user function's argument.
				if (ctx ~ /^call:/ && (substr(ctx, 6) in FN) && T[k + 1] == "[" && T[MATCH[k + 1] + 1] == "+" && strarr(f, nm))
					report("ERROR", TL[k], "string-element-argument", "`" nm "[...]` holds strings and leads `+` in the argument of " substr(ctx, 6) "(): `')' expected` at the `+`. Assign it first, or lead with \"\" (The parser, 3. What an argument may hold)")
				# Property.get straight into a user function.
				if (dotted_at(k) == "Property.get" && ctx ~ /^call:/ && (substr(ctx, 6) in FN))
					report("ERROR", TL[k], "string-call-leads", "Property.get(...) passed straight into a user function: `Numeric return value expected`. Assign it first (The parser, 2. A string-returning call may not lead an operator)")
				# Restriction 4: an array-returning call as an argument.
				if ((nm in FN) && T[k + 1] == "(" && KIND[nm] == "A" && ctx ~ /^call:/ && (op == "," || op == ")"))
					report("ERROR", TL[k], "array-call-argument", "`" nm "()` returns an array and is passed straight to " substr(ctx, 6) "(): `Array expected`, or 0 silently into Array.concat. Assign it first (The parser, restriction 4)")
				# Array.concat takes an array variable whole, so a.length as its argument stops it.
				if (ctx == "call:Array.concat" && T[k + 1] == "." && T[k + 2] == "length" && (T[k + 3] == "," || T[k + 3] == ")"))
					report("ERROR", TL[k], "concat-length", "Array.concat takes an array variable whole, so `" nm ".length` as its argument stops the macro: `';' expected`. Assign it first (The parser, restriction 4)")
				# A number-led + is arithmetic: the string becomes NaN.
				if (kd == "N" && op == "+" && TY[e + 1] == "str") {
					if (ctx == "assign" || ctx == "return" || (ctx ~ /^call:/ && (substr(ctx, 6) in FN)) || ctx == "call:d2s")
						report("ERROR", TL[k], "number-led-concat", "an expression led by a number is arithmetic, so `" dotted_at(k) " + \"...\"` gives NaN; lead with \"\" or d2s() (The parser, restriction 3, Five shapes parse and deliver a wrong value)")
				}
			}
			# Reads and writes inside a function.
			if (f != "" && T[k + 1] != "(" && T[k - 1] != "function" && !PARAM[f, nm]) {
				x = k + 1; if (T[x] == "[") x = MATCH[x] + 1
				if (T[k + 1] == "[" && isassignop(T[x]) && !LOCAL[f, nm] && !VARG[nm] && ELEMW[f, nm] == k)
					report("ERROR", TL[k], "outer-element-write", "a function writes an element of `" nm "`, which is neither its own nor a file-scope var: `Undefined identifier` (Variables and scope, A function can read an outer variable but cannot write one)")
				if (T[k + 1] != "[" && (T[x] == "=" ) && !VARG[nm] && TOP[nm] && !WARNEDLOCAL[f, nm]++)
					report("WARN", TL[k], "local-shadows-main", "`" nm "` is assigned in the main code without var; this write makes a function-local and the main code's value is unchanged (Variables and scope, A function can read an outer variable but cannot write one)")
				# A loop counter that is a file-scope var is the global, not a local.
				if (T[k - 1] == "(" && T[k - 2] == "for" && T[x] == "=" && VARG[nm] && !WARNEDVAR[f, nm]++)
					report("WARN", TL[k], "var-loop-counter", "the loop counter `" nm "` is a file-scope var, so this function's loop writes the global; rename it (Variables and scope, Inside a function, a var's name is the global)")
			}
			# A name nothing ever assigns.
			if (T[k + 1] != "(" && T[k - 1] != "function" && !ANY[nm] && !BUILTIN[nm] && !(nm in FN) && !(f != "" && PARAM[f, nm]) && T[k - 1] != "var" && !UNDEF[nm]++)
				report("ERROR", TL[k], "undeclared-name", "`" nm "` is never declared or assigned in this file: `Undefined variable` when this line runs (Variables and scope, Reading a name that was never declared)")
		}
		# After a string, numbers next to each other are added before they are joined.
		if (TY[k] == "str" && T[k + 1] == "+") joined_numbers(f, k)
		# lengthOf with a variable first reads the variable alone, and the macro stops at the plus.
		if (T[k] == "lengthOf" && !isdotted(k) && T[k + 1] == "(" && TY[k + 2] == "id" && T[k + 3] == "+" && !BUILTIN[T[k + 2]] && !KEYWORD[T[k + 2]] && !(T[k + 2] in FN))
			report("ERROR", TL[k], "lengthof-variable-sum", "`lengthOf(" T[k + 2] " + ...)` reads `" T[k + 2] "` alone, and the macro stops at the plus: `')' expected`. Assign the sum first, or lead with \"\" (The parser, lengthOf(x + \"s\") aborts)")
	}
}
# From the string literal at k, the + chain after it: two operands in a row that
# are plainly numbers are added first, "" + 6 + 1 is "7". Plainly a number: a
# numeric literal, a .length, nResults, nImages or nSlices, or a for loop's
# counter. A variable of unknown type stays out of reach.
function joined_numbers(f, k,    j, e, x, last) {
	j = k + 1; last = ""
	while (T[j] == "+") {
		e = j + 1
		if (TY[e] == "str") { last = ""; j = e + 1; continue }
		x = plain_number(f, e)
		if (x && last != "")
			report("ERROR", TL[e], "joined-numbers", "after a string, `" last " + " joined_text(e, x - 1) "` are numbers next to each other and are added before they are joined: `\"\" + 6 + 1` is `\"7\"`. Put a string between them, or d2s() each (The parser, Five shapes parse and deliver a wrong value)")
		if (x) { last = joined_text(e, x - 1); j = x; continue }
		last = ""
		j = after_operand(e)
	}
}
# The token after the operand at e when it is plainly a number, else 0.
function plain_number(f, e,    nm) {
	if (TY[e] == "num") return e + 1
	if (TY[e] != "id" || isdotted(e) || KEYWORD[T[e]]) return 0
	nm = T[e]
	if (T[e + 1] == "." && T[e + 2] == "length") return e + 3
	if (T[e + 1] == "(" || T[e + 1] == "[" || T[e + 1] == ".") return 0
	if (nm == "nResults" || nm == "nImages" || nm == "nSlices") return e + 1
	if (for_counter(f, nm)) return e + 1
	return 0
}
# A name a for loop in scope f starts at a number, and nothing assigns a string.
function for_counter(f, nm,    k) {
	if (FORKEY != FNAME SUBSEP NT) {
		delete FORVAR; FORKEY = FNAME SUBSEP NT
		for (k = 1; k + 4 <= NT; k++)
			if (T[k] == "for" && T[k + 1] == "(" && TY[k + 2] == "id" && T[k + 3] == "=" && leadkind(OWNER[k], k + 4) == "N") FORVAR[OWNER[k], T[k + 2]] = 1
	}
	if (!((f, nm) in FORVAR)) return 0
	if (((f, nm) in VKIND) && VKIND[f, nm] == "S") return 0
	return 1
}
function joined_text(a, b,    s, j) { s = ""; for (j = a; j <= b; j++) s = s T[j]; return s }
function dotted_at(k,    nm) {
	nm = T[k]
	while (T[k + 1] == "." && TY[k + 2] == "id") { nm = nm "." T[k + 2]; k += 2 }
	return nm
}
function joined(a, b,    s, j) { s = ""; for (j = a; j <= b; j++) s = s " " T[j]; return s }
function countargs(open,    j, cl, n) {
	cl = MATCH[open]
	if (cl == open + 1) return 0
	n = 1
	for (j = open + 1; j < cl; j++) {
		if (T[j] == "(" || T[j] == "[") { j = MATCH[j]; continue }
		if (T[j] == ",") n++
	}
	return n
}

# ---------------------------------------------------------------- the rulebook itself
# Headings, the top list's pointers, and the built-ins each chapter names in an
# entry's heading, in the paragraph that opens it, or in a later paragraph's
# bold lead. A paragraph is read whole, so where its lines break changes nothing.
function norm(x) { gsub(/⚠/, "", x); gsub(/[ \t]+/, " ", x); sub(/^ /, "", x); sub(/ $/, "", x); return tolower(x) }
function rulebookline(    h, line) {
	# Every command the rulebook shows as run("..."), anywhere, code included.
	line = $0
	while (match(line, /run\("[^".]+/)) { CMDS[substr(line, RSTART + 5, RLENGTH - 5)] = 1; line = substr(line, RSTART + RLENGTH) }
	if ($0 ~ /^```/) { incode = !incode; rulebookpara(); return }
	if (incode) return
	if ($0 ~ /^(> )?#+ /) { h = $0; sub(/^(> )?#+ /, "", h); HEAD[norm(h)] = 1 }
	if ($0 ~ /^## /) { rulebookpara(); sec = substr($0, 4); part = (sec == "Most common mistakes") ? "top" : (sec == "Index by built-in") ? "index" : "body"; opening = 1; return }
	if (part == "top") { TOPTEXT = TOPTEXT " " $0; return }
	if (part == "index") { if ($0 ~ /^- `/) OLDINDEX = OLDINDEX $0 "\n"; return }
	if ($0 ~ /^(> )?#+ /) { rulebookpara(); rulebooknames($0, 1); opening = 1; return }
	if ($0 ~ /^[ \t]*$/ || $0 ~ /^(\||---)/) { rulebookpara(); return }
	if (PARA != "" && $0 ~ /^[ \t]*[-*] /) rulebookpara()
	PARA = PARA " " $0
}
# The paragraph just ended: whole when it opens its entry, else its bold lead.
function rulebookpara(    s) {
	s = PARA; PARA = ""
	if (s == "") return
	sub(/^ (> )?/, "", s)
	if (opening) rulebooknames(s)
	else if (match(s, /^\*\*([^*]|\*[^*])+\*\*/)) rulebooknames(substr(s, 1, RLENGTH))
	opening = 0
}
# In a heading every name counts. In text, an IJ. name is indexed only when a
# macro can call it: the rest are ImageJ's Java methods, named to explain a cause.
function rulebooknames(line, heading,    span, s, nm, root, before) {
	while (match(line, /`[^`]+`/)) {
		span = substr(line, RSTART + 1, RLENGTH - 2); line = substr(line, RSTART + RLENGTH)
		s = span
		while (match(s, /run\("[^".]+/)) { indexadd("run(\"" substr(s, RSTART + 5, RLENGTH - 5) "\")", sec); s = substr(s, RSTART + RLENGTH) }
		# A command named bare (`Analyze Particles`), resolved once every run("...") is known.
		if (span ~ /^[A-Z][A-Za-z0-9 -]*(\.\.\.)?$/) { s = span; sub(/\.\.\.$/, "", s); NC++; CAND[NC] = s; CSEC[NC] = sec }
		# A built-in named bare (`setMinAndMax`, `Overlay.size`).
		if ((span ~ /^[a-z][A-Za-z0-9]*$/ && span != "run" && BUILTIN[span] && !KEYWORD[span]) || (span ~ /^[A-Z][A-Za-z]*\.[A-Za-z][A-Za-z0-9]*$/ && BUILTIN[substr(span, 1, index(span, ".") - 1)] && (heading || macroname(span)))) indexadd(span, sec)
		s = span; before = ""
		while (match(s, /[A-Za-z][A-Za-z0-9]*(\.[A-Za-z][A-Za-z0-9]*)? *\(/)) {
			if (RSTART > 1) before = substr(s, RSTART - 1, 1)
			nm = substr(s, RSTART, RLENGTH); sub(/ *\($/, "", nm); s = substr(s, RSTART + RLENGTH)
			root = nm; sub(/\..*/, "", root)
			# x.getWidth() is a Java method, not the built-in of that name
			if (nm == "run" || before == ".") { before = ""; continue }
			before = ""
			if ((index(nm, ".") && BUILTIN[root] && root ~ /^[A-Z]/ && (heading || macroname(nm))) || (nm ~ /^[a-z][A-Za-z0-9]*$/ && BUILTIN[nm] && !KEYWORD[nm])) indexadd(nm, sec)
		}
	}
}
function macroname(nm) {
	return nm !~ /^IJ\./ || nm ~ /^IJ\.(checksum|currentMemory|deleteRows|freeMemory|getFullVersion|getToolName|log|maxMemory|pad|redirectErrorMessages|renameResults)$/
}
function indexadd(n, s) {
	if ((n, s) in GOT) return
	GOT[n, s] = 1
	IDX[n] = (n in IDX) ? IDX[n] "; " s : s
}
function rulebookend(    t, i, j, n, k, items, item, ptr, new, npt) {
	rulebookpara()
	# Every pointer in the top list: the *...* names after each item's arrow.
	n = split(TOPTEXT, items, / [0-9]+\. \*\*/)
	npt = 0
	for (i = 2; i <= n; i++) {
		j = index(items[i], "→")
		if (!j) { printf "%s: ERROR rulebook-pointer: top-list item %d points to no entry\n", FILENAME, i - 1; nerr++; continue }
		item = substr(items[i], j)
		while (match(item, /\*[^*]+\*/)) {
			ptr = substr(item, RSTART + 1, RLENGTH - 2); item = substr(item, RSTART + RLENGTH); npt++
			if (!(norm(ptr) in HEAD)) { printf "%s: ERROR rulebook-pointer: the top list points to \"%s\", which is no heading\n", FILENAME, ptr; nerr++ }
		}
	}
	if (npt == 0) { printf "%s: ERROR rulebook-pointer: no top list found\n", FILENAME; nerr++ }
	for (i = 1; i <= NC; i++) if (CAND[i] in CMDS) indexadd("run(\"" CAND[i] "\")", CSEC[i])
	n = asorti(IDX, k, "@ind_str_asc")
	new = ""
	for (i = 1; i <= n; i++) new = new "- `" k[i] "` — " IDX[k[i]] "\n"
	if (new != OLDINDEX) { printf "%s: ERROR rulebook-index: the Index by built-in is not current; paste the list below over it\n", FILENAME; nerr++ }
	printf "%s", new > "/dev/stderr"
}
