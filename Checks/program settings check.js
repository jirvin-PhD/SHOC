// Copyright (C) 2026 University of Rochester
// Licensed under the GNU General Public License v3.0 or later; see LICENSE.txt.
//
// PROGRAM SETTINGS, verify.sh's settings check: the window
// (Shared scripts/Program settings.js) against the programs' own reader
// (ReadSettings, SettingValue, SettingRefusal, both programs), run through
// ImageJ's macro interpreter in this JVM, each program's text whole but for its
// first calls:
//   the rules: every setting's rule, taken and refused at each edge, in the
//     window and in both programs, the same answer in the same words
//   the defaults: the window's, both programs' and the measured constants'
//     values above them, one set of numbers
//   Save, then read back: the window's values saved, then read by each
//     program's reader as they were typed, and the record's lines, each value
//     away from its default followed by it
//   a refused value: said in red, naming its setting, the first in the
//     window's order, and nothing written
//   Restore defaults: the fields at the defaults, nothing written. Cancel
//     writes nothing
//   files with bad values: each value the reader would replace shown at its
//     default by the window and used at it by both programs, the first of two
//     lines for one key read, CRLF read, and a Save over them keeping the last
//     calculated offsets, which the programs still read. A file naming none of
//     the five, and none at all, are the defaults, and a harness writes none
//   the folder: the window's settings file is the one the programs build from
//     ImageJ's preferences folder, which the programs write with the defaults
//     when there is none, the window's text for the defaults byte for byte
//   the first window: Program settings in the bottom row, left of Calculate
//     channel offset from beads, opening its window without answering, the
//     first window up as it was; and both windows drawn
//
// Run from the Plugin folder, with user.home a scratch folder, so ImageJ's
// preferences folder is one made here (the check refuses to run on any other):
//   java -Duser.home=<scratch>/home -cp <nashorn-core>;<asm jars>;<ij jar>
//     org.openjdk.nashorn.tools.Shell "Checks/program settings check.js" --
//     Nashorn <Plugin folder/> <scratch folder/>
//   java -Duser.home=<scratch>/home -cp <rhino jar>;<ij jar>
//     org.mozilla.javascript.tools.shell.Main "Checks/program settings check.js"
//     Rhino <Plugin folder/> <scratch folder/>
// The last line is "<engine>: <n> passed, <m> failed". ES5 for both engines.

var ENGINE = "" + arguments[0];
var DIR = ("" + arguments[1]).replace(/\\/g, "/");
var TMP = ("" + arguments[2]).replace(/\\/g, "/");
if (TMP.charAt(TMP.length - 1) != "/") TMP += "/";
var NAME = "SHOC image alignment";
var J = Packages.java;
function readText(p) {
	return "" + new J.lang.String(J.nio.file.Files.readAllBytes(J.nio.file.Paths.get(p)), "UTF-8");
}
function writeText(p, text) {
	var f = new J.io.File(p);
	f.getParentFile().mkdirs();
	J.nio.file.Files.write(f.toPath(), new J.lang.String(text).getBytes("UTF-8"));
}
function exists(p) { return new J.io.File(p).isFile(); }
function gone(p) { var f = new J.io.File(p); if (f.isFile()) f["delete"](); }
function md5(p) {
	if (!exists(p)) return "none";
	var d = J.security.MessageDigest.getInstance("MD5").digest(J.nio.file.Files.readAllBytes(J.nio.file.Paths.get(p)));
	var out = "";
	for (var i = 0; i < d.length; i++) out += ("0" + ((d[i] & 0xFF).toString(16))).slice(-2);
	return out;
}
var passed = 0, failed = 0;
function ok(name, cond) { if (cond) passed++; else { failed++; print("  FAIL " + name); } }
function same(name, got, want) {
	if (("" + got) === ("" + want)) passed++;
	else { failed++; print("  FAIL " + name + ": [" + got + "], expected [" + want + "]"); }
}

var PS = eval(readText(DIR + "Shared scripts/Program settings.js") + "\nProgramSettings;");
var KEYS = ["OffsetSearchRange", "BackgroundFlattening", "STRUCTURE_MIN", "ShiftCandidateMargin", "AlignmentOutlierDistance"];

// ---- the scratch folder, and ImageJ's preferences folder in it ----
var PREFS = ("" + Packages.ij.IJ.getDirectory("preferences")).replace(/\\/g, "/");
var HOME = ("" + J.lang.System.getProperty("user.home")).replace(/\\/g, "/");
var safe = PREFS.indexOf(HOME) == 0 && (HOME + "/").indexOf(TMP) == 0;
if (!safe) {
	print("  FAIL ImageJ's preferences folder is not under the scratch folder: " + PREFS + " (user.home " + HOME + ", scratch " + TMP + "). Run with -Duser.home=<scratch>/home");
	print(ENGINE + ": 0 passed, 1 failed");
	J.lang.System.exit(1);
}
new J.io.File(PREFS).mkdirs();
var PREFS_FILE = PREFS + NAME + ".txt";
gone(PREFS_FILE);

// ---- the rules: [key, text, the window's words] ----
var W100 = "Enter the search range in whole pixels, such as 100";
var CASES = [
	["OffsetSearchRange", "100", ""],
	["OffsetSearchRange", "1", ""],
	["OffsetSearchRange", "0", "The search range must be 1 px or more"],
	["OffsetSearchRange", "007", ""],
	["OffsetSearchRange", " 75 ", ""],
	["OffsetSearchRange", "\t60", ""],
	["OffsetSearchRange", "2147483647", ""],
	["OffsetSearchRange", "2147483648", ""],
	["OffsetSearchRange", "99999999999", ""],
	["OffsetSearchRange", "50.5", W100],
	["OffsetSearchRange", "50.", W100],
	["OffsetSearchRange", "-5", W100],
	["OffsetSearchRange", "+5", W100],
	["OffsetSearchRange", "1e2", W100],
	["OffsetSearchRange", "abc", W100],
	["OffsetSearchRange", "", W100],
	["BackgroundFlattening", "2", ""],
	["BackgroundFlattening", "0.1", ""],
	["BackgroundFlattening", "0.10", ""],
	["BackgroundFlattening", "0.0999", "The high-pass filter must be 0.1 px or more"],
	["BackgroundFlattening", "0.09", "The high-pass filter must be 0.1 px or more"],
	["BackgroundFlattening", "0", "The high-pass filter must be 0.1 px or more"],
	["BackgroundFlattening", "-1", "The high-pass filter must be 0.1 px or more"],
	["BackgroundFlattening", ".5", ""],
	["BackgroundFlattening", "5.", ""],
	["BackgroundFlattening", " 3.25\t", ""],
	["BackgroundFlattening", "40", ""],
	["BackgroundFlattening", "2,5", "Enter the high-pass filter in pixels, such as 2"],
	["BackgroundFlattening", "1e1", "Enter the high-pass filter in pixels, such as 2"],
	["BackgroundFlattening", ".", "Enter the high-pass filter in pixels, such as 2"],
	["BackgroundFlattening", "", "Enter the high-pass filter in pixels, such as 2"],
	["STRUCTURE_MIN", "5", ""],
	["STRUCTURE_MIN", "0", ""],
	["STRUCTURE_MIN", "-0", ""],
	["STRUCTURE_MIN", "0.0", ""],
	["STRUCTURE_MIN", "12.5", ""],
	["STRUCTURE_MIN", "-0.001", "The structure score cutoff must be 0 or more"],
	["STRUCTURE_MIN", "-3", "The structure score cutoff must be 0 or more"],
	["STRUCTURE_MIN", "+3", "Enter the structure score cutoff as a number, such as 5"],
	["STRUCTURE_MIN", "x", "Enter the structure score cutoff as a number, such as 5"],
	["STRUCTURE_MIN", "", "Enter the structure score cutoff as a number, such as 5"],
	["ShiftCandidateMargin", "2", ""],
	["ShiftCandidateMargin", "1", ""],
	["ShiftCandidateMargin", "1.0", ""],
	["ShiftCandidateMargin", "1.25", ""],
	["ShiftCandidateMargin", "0.999", "The candidate margin must be 1 or more"],
	["ShiftCandidateMargin", "0", "The candidate margin must be 1 or more"],
	["ShiftCandidateMargin", "-2", "The candidate margin must be 1 or more"],
	["ShiftCandidateMargin", "two", "Enter the candidate margin as a number, such as 2"],
	["ShiftCandidateMargin", "", "Enter the candidate margin as a number, such as 2"],
	["AlignmentOutlierDistance", "5", ""],
	["AlignmentOutlierDistance", "0.001", ""],
	["AlignmentOutlierDistance", "7.5", ""],
	["AlignmentOutlierDistance", "0", "The outlier distance must be more than 0 px"],
	["AlignmentOutlierDistance", "0.000", "The outlier distance must be more than 0 px"],
	["AlignmentOutlierDistance", "-0", "The outlier distance must be more than 0 px"],
	["AlignmentOutlierDistance", "-2", "The outlier distance must be more than 0 px"],
	["AlignmentOutlierDistance", "5px", "Enter the outlier distance in pixels, such as 5"],
	["AlignmentOutlierDistance", "", "Enter the outlier distance in pixels, such as 5"]
];
var edges = {};
for (var c = 0; c < CASES.length; c++) {
	same("the window's rule, " + CASES[c][0] + " [" + CASES[c][1] + "]", PS.refusal(CASES[c][0], CASES[c][1]), CASES[c][2]);
	edges[CASES[c][0]] = (edges[CASES[c][0]] || 0) + 1;
}
ok("every setting has cases", KEYS.length == 5 && edges.OffsetSearchRange > 0 && edges.BackgroundFlattening > 0 && edges.STRUCTURE_MIN > 0
	&& edges.ShiftCandidateMargin > 0 && edges.AlignmentOutlierDistance > 0);
// The window's settings: five, in its order, each a label, its unit, its default and a line, none ending in a period or holding a semicolon
same("the window's settings, in its order", PS.ITEMS.map(function(x) { return x.key; }).join(","), KEYS.join(","));
same("the window's labels", PS.ITEMS.map(function(x) { return x.label; }).join("|"), "Search range|High-pass filter|Structure score cutoff|Candidate margin|Outlier distance");
same("the window's units", PS.ITEMS.map(function(x) { return x.unit; }).join("|"), "px|px|||px");
for (var it = 0; it < PS.ITEMS.length; it++) {
	var line = PS.ITEMS[it].line;
	ok(PS.ITEMS[it].label + "'s line: no end period, no semicolon, no dash for a stop", line.length > 0 && line.charAt(line.length - 1) != "." && line.indexOf(";") < 0 && line.indexOf(" - ") < 0);
}
for (var cw = 0; cw < CASES.length; cw++) {
	var words = CASES[cw][2];
	if (words != "") ok("the refusal [" + words + "]: no end period, no semicolon", words.charAt(words.length - 1) != "." && words.indexOf(";") < 0);
}

// ---- the files the window writes, and the bad ones ----
function folder(n) { return TMP + n + "/"; }
var A = folder("saved"), B = folder("bad crlf"), C = folder("partly bad"), D = folder("offsets only"), E = folder("none");
var FA = A + NAME + ".txt", FB = B + NAME + ".txt", FC = C + NAME + ".txt", FD = D + NAME + ".txt", FE = E + NAME + ".txt";
var all = [FA, FB, FC, FD, FE];
for (var g = 0; g < all.length; g++) gone(all[g]);
new J.io.File(E).mkdirs();
var OFFSETS = "# The last calculated offsets, for Deterministic offset. Deleting these lines forgets them\n"
	+ "LastOffsetsFrom=C:/Data/Beads 2026/\nLastOffsetsWhen=2026-12-14 at 9:05 AM\nLastOffsetsMs=1765700000000\nLastOffsetsReference=1\n"
	+ "LastOffsetsNames=DAPI\tGFP\tmCherry\nLastOffsetsX=0,3,-2\nLastOffsetsY=0,-1,4\nLastOffsetsSubpixelX=none,2.875,-1.750\nLastOffsetsSubpixelY=none,-1.125,3.500\n";
var HEAD = "# " + NAME + " settings. Delete this file to return to the defaults.\n";

// Save: the window built on folder A, its fields typed, Save pressed
var TYPED = { OffsetSearchRange: " 60", BackgroundFlattening: "1.5", STRUCTURE_MIN: "3", ShiftCandidateMargin: "1.25", AlignmentOutlierDistance: "7.5 " };
var T = PS.build({ name: NAME, folder: A });
same("the window's file in a given folder", T.path, FA);
var startAt = [];
for (var k0 = 0; k0 < KEYS.length; k0++) startAt.push("" + T.fields[KEYS[k0]].getText());
same("with no file the window opens on the defaults", startAt.join(","), "100,2,5,2,5");
for (var k1 = 0; k1 < KEYS.length; k1++) T.fields[KEYS[k1]].setText(TYPED[KEYS[k1]]);
same("Save with every value taken", PS.press(T, "save"), "Saved");
same("Save answers the window Save", T.answer, "Save");
ok("Save wrote the file", exists(FA));
same("the saved file: the programs' opening line, the five keys in the file's order", exists(FA) ? readText(FA) : "",
	HEAD + "OffsetSearchRange=60\nBackgroundFlattening=1.5\nShiftCandidateMargin=1.25\nAlignmentOutlierDistance=7.5\nSTRUCTURE_MIN=3\n");
var back = PS.read(FA);
same("the window opened again shows what was saved", [back.values.OffsetSearchRange, back.values.BackgroundFlattening, back.values.STRUCTURE_MIN,
	back.values.ShiftCandidateMargin, back.values.AlignmentOutlierDistance].join(","), "60,1.5,3,1.25,7.5");

// A refused value: said in red, the first in the window's order, nothing written
var savedMd5 = md5(FA);
var T2 = PS.build({ name: NAME, folder: A });
T2.fields.STRUCTURE_MIN.setText("-1");
T2.fields.AlignmentOutlierDistance.setText("0");
same("Save with two refused values: the first in the window's order", PS.press(T2, "save"), "The structure score cutoff must be 0 or more");
same("the red line names it", "" + T2.red.getText(), "The structure score cutoff must be 0 or more");
same("a refusal writes nothing", md5(FA), savedMd5);
same("a refusal leaves the window up", T2.answer, "Cancel");
T2.fields.STRUCTURE_MIN.setText("4");
same("the next refused value once the first is put right", PS.press(T2, "save"), "The outlier distance must be more than 0 px");
same("still nothing written", md5(FA), savedMd5);
// Restore defaults: the fields at the defaults, nothing written, the red line cleared; Cancel writes nothing
same("Restore defaults", PS.press(T2, "defaults"), "Defaults");
var atDef = [];
for (var k2 = 0; k2 < KEYS.length; k2++) atDef.push("" + T2.fields[KEYS[k2]].getText());
same("Restore defaults fills every field with its default", atDef.join(","), "100,2,5,2,5");
same("Restore defaults clears the red line", "" + T2.red.getText(), " ");
same("Restore defaults writes nothing", md5(FA), savedMd5);
same("Cancel", PS.press(T2, "cancel"), "Cancel");
same("Cancel writes nothing", md5(FA), savedMd5);
// Restore defaults, then Save: the defaults written
var T3 = PS.build({ name: NAME, folder: C });
// (folder C is written below as a bad file; this window is only built here)

// Files with bad values. B: every value refused, CRLF, the last offsets after them
writeText(FB, (HEAD + "OffsetSearchRange=12.5\nBackgroundFlattening=0.05\nShiftCandidateMargin=0.5\nAlignmentOutlierDistance=0\nSTRUCTURE_MIN=abc\n" + OFFSETS).replace(/\n/g, "\r\n"));
// C: some taken, a key twice (the first read), one indented (not a key line), one empty
writeText(FC, HEAD + "STRUCTURE_MIN=-3\nOffsetSearchRange=80\nSTRUCTURE_MIN=4\n BackgroundFlattening=3\nShiftCandidateMargin=\nAlignmentOutlierDistance=2.5\n" + OFFSETS);
// D: the last offsets alone, as a harness's config holds them
writeText(FD, HEAD + OFFSETS);
var rb = PS.read(FB), rc = PS.read(FC), rd = PS.read(FD), re = PS.read(FE);
same("bad values: the window shows the defaults", [rb.values.OffsetSearchRange, rb.values.BackgroundFlattening, rb.values.STRUCTURE_MIN, rb.values.ShiftCandidateMargin, rb.values.AlignmentOutlierDistance].join(","), "100,2,5,2,5");
same("bad values: each replaced", rb.replaced.join(","), "OffsetSearchRange,BackgroundFlattening,STRUCTURE_MIN,ShiftCandidateMargin,AlignmentOutlierDistance");
same("partly bad: the first of two lines read, an indented key not read", [rc.values.OffsetSearchRange, rc.values.BackgroundFlattening, rc.values.STRUCTURE_MIN, rc.values.ShiftCandidateMargin, rc.values.AlignmentOutlierDistance].join(","), "80,2,5,2,2.5");
same("partly bad: replaced", rc.replaced.join(","), "STRUCTURE_MIN,ShiftCandidateMargin");
same("the last offsets alone: the defaults, nothing replaced", [rd.exists, rd.values.OffsetSearchRange, rd.values.STRUCTURE_MIN, rd.replaced.length].join(","), "true,100,5,0");
same("no file: the defaults", [re.exists, re.values.OffsetSearchRange, re.values.STRUCTURE_MIN].join(","), "false,100,5");
// The window built on C shows what the programs would use
var shownC = [];
for (var k3 = 0; k3 < KEYS.length; k3++) shownC.push("" + T3.fields[KEYS[k3]].getText());
same("the window on a partly bad file (built before it was written: the defaults)", shownC.join(","), "100,2,5,2,5");
var T4 = PS.build({ name: NAME, folder: C });
var shownC2 = [];
for (var k4 = 0; k4 < KEYS.length; k4++) shownC2.push("" + T4.fields[KEYS[k4]].getText());
same("the window on a partly bad file shows what the programs would use", shownC2.join(","), "80,2,5,2,2.5");

// Saving over the bad CRLF file keeps the last offsets, which the programs read after (below)
var B2 = folder("bad saved"), FB2 = B2 + NAME + ".txt";
gone(FB2);
writeText(FB2, readText(FB));
var T5 = PS.build({ name: NAME, folder: B2 });
T5.fields.STRUCTURE_MIN.setText("6");
same("Save over the bad file", PS.press(T5, "save"), "Saved");
same("the bad file saved: its opening line, the five keys, the last offsets as they were, no CR",
	readText(FB2), HEAD + "OffsetSearchRange=100\nBackgroundFlattening=2\nShiftCandidateMargin=2\nAlignmentOutlierDistance=5\nSTRUCTURE_MIN=6\n" + OFFSETS);
// fileText alone: a file with no opening comment gets the programs' line, every earlier key line dropped
same("fileText, a file of keys alone", PS.fileText("STRUCTURE_MIN=1\nfoo=bar\nSTRUCTURE_MIN=2\n\n", PS.defaults(), NAME),
	HEAD + "OffsetSearchRange=100\nBackgroundFlattening=2\nShiftCandidateMargin=2\nAlignmentOutlierDistance=5\nSTRUCTURE_MIN=5\nfoo=bar\n");
same("fileText, no file: the defaults file", PS.fileText("", PS.defaults(), NAME), HEAD + "OffsetSearchRange=100\nBackgroundFlattening=2\nShiftCandidateMargin=2\nAlignmentOutlierDistance=5\nSTRUCTURE_MIN=5\n");

// ---- the programs' reader, through ImageJ's macro interpreter ----
function q(s) {
	return "\"" + ("" + s).replace(/\\/g, "\\\\").replace(/"/g, "\\\"").replace(/\t/g, "\\t").replace(/\r/g, "\\r").replace(/\n/g, "\\n") + "\"";
}
function body(file) {
	var prog = readText(DIR + file);
	var first = prog.indexOf("\nCaRoot = ProgramRoot();\n");
	var main = (file.indexOf("many") >= 0) ? "\nManyMain();\n" : "\nSingleMain();\n";
	var end = prog.indexOf(main);
	if (first < 0 || end < first) throw file + "'s first calls are not where this check looks for them";
	return prog.substring(0, first + 1) + prog.substring(end + main.length);
}
var SAY = "function PsSay(psKey, psValue) {\n\tPsSaid = PsSaid + psKey + \"=\" + replace(\"\" + psValue, \"\\n\", \"|\") + \"\\n\";\n}\n";
function runMacro(file, drive, saidFile) {
	gone(saidFile);
	var interp = new Packages.ij.macro.Interpreter();
	interp.setIgnoreErrors(true);
	try {
		interp.run(body(file) + "\nvar PsSaid = \"\";\n" + drive.join("\n") + "\nFile.saveString(PsSaid, " + q(saidFile) + ");\n" + SAY);
	} catch (e) {
		ok(file + ": the macro ran (" + e + ")", false);
	}
	var err = interp.getErrorMessage();
	if (err != null && ("" + err) != "") ok(file + ": the macro ran (" + err + ")", false);
	var S = {};
	if (!exists(saidFile)) { ok(file + ": the macro said nothing", false); return S; }
	var lines = readText(saidFile).split("\n");
	for (var i = 0; i < lines.length; i++) {
		var at = lines[i].indexOf("=");
		if (at > 0) S[lines[i].substring(0, at)] = lines[i].substring(at + 1);
	}
	return S;
}
// The five values as a program holds them, to 9 decimals, and where they came from
function dumpLines(tag) {
	return "PsSay(" + q(tag) + ", d2s(OffsetSearchRange, 9) + \",\" + d2s(BackgroundFlattening, 9) + \",\" + d2s(STRUCTURE_MIN, 9) + \",\" + d2s(ShiftCandidateMargin, 9) + \",\" + d2s(AlignmentOutlierDistance, 9)); PsSay(" + q(tag + " from") + ", SettingsFrom);";
}
// Each read starts from the measured constants' values, as a run does
var RESET = "OffsetSearchRange = 100; BackgroundFlattening = 2; STRUCTURE_MIN = 5; ShiftCandidateMargin = 2.0; AlignmentOutlierDistance = 5; SettingsPath = \"\";";
function harnessRead(tag, dir) {
	return RESET + " Scripted = 1; ScConfig = " + q(dir) + "; ReadSettings(); " + dumpLines(tag);
}
function nine(text) { return parseFloat(PS.trim(text)).toFixed(9); }
function want(values) {
	var out = [];
	for (var i = 0; i < KEYS.length; i++) out.push(nine(values[KEYS[i]]));
	return out.join(",");
}
var DEF9 = want(PS.defaults());

var PROGRAMS = ["Align single image.ijm", "Align many images.ijm"];
for (var pg = 0; pg < PROGRAMS.length; pg++) {
	var file = PROGRAMS[pg], lab = (pg == 0) ? "single" : "many";
	var prog = readText(DIR + file);
	// The defaults: the measured constants' values, the program's own defaults and the window's
	var mv = [], dv = [];
	var mnames = ["OffsetSearchRange", "BackgroundFlattening", "STRUCTURE_MIN", "ShiftCandidateMargin", "AlignmentOutlierDistance"];
	var dnames = ["SEARCH_RANGE_DEFAULT", "HIGH_PASS_DEFAULT", "CUTOFF_DEFAULT", "MARGIN_DEFAULT", "OUTLIER_DEFAULT"];
	for (var m = 0; m < 5; m++) {
		var mm = new RegExp("\\n\\tvar " + mnames[m] + " = ([0-9.]+);").exec(prog);
		var dm = new RegExp("\\n\\tvar " + dnames[m] + " = ([0-9.]+);").exec(prog);
		mv.push(mm ? parseFloat(mm[1]).toFixed(9) : "missing");
		dv.push(dm ? parseFloat(dm[1]).toFixed(9) : "missing");
	}
	same(lab + ": the measured constants' values are the window's defaults", mv.join(","), DEF9);
	same(lab + ": the program's defaults are the window's", dv.join(","), DEF9);

	// The rules, case by case, the program's words against the window's
	var drive = [];
	for (var r = 0; r < CASES.length; r++) {
		drive.push("psW = SettingRefusal(" + q(CASES[r][0]) + ", " + q(CASES[r][1]) + "); PsSay(\"rule " + r + "\", psW);");
		drive.push("psV = SettingValue(newArray(" + q(CASES[r][0] + "=" + CASES[r][1]) + "), " + q(CASES[r][0]) + ", -77); PsSay(\"value " + r + "\", d2s(psV, 9));");
	}
	// The record's numbers and lines
	var NUM = [[5, "5"], [0, "0"], [-0, "0"], [1.5, "1.5"], [0.1, "0.1"], [2.25, "2.25"], [100, "100"], [0.000001, "0.000001"], [12.3456789, "12.345679"]];
	for (var n = 0; n < NUM.length; n++) drive.push("psN = SettingNumber(" + NUM[n][0] + "); PsSay(\"number " + n + "\", psN);");
	drive.push("psL = SettingLine(\"Structure score cutoff\", 3, \"\", CUTOFF_DEFAULT, \"\"); PsSay(\"line cutoff 3\", psL);");
	drive.push("psL = SettingLine(\"Structure score cutoff\", 5, \"\", CUTOFF_DEFAULT, \"\"); PsSay(\"line cutoff 5\", psL);");
	drive.push("psL = SettingLine(\"Search range\", 50, \" px\", SEARCH_RANGE_DEFAULT, \", as set on the channel screen\"); PsSay(\"line range 50\", psL);");
	drive.push("psL = SettingLine(\"High-pass filter\", 1.5, \" px\", HIGH_PASS_DEFAULT, \"\"); PsSay(\"line pass 1.5\", psL);");
	// Each file read as a harness reads its config folder
	drive.push(harnessRead("saved", A));
	drive.push(harnessRead("bad", B));
	drive.push(harnessRead("partly", C));
	drive.push(harnessRead("offsets", D));
	drive.push(harnessRead("none", E));
	drive.push(harnessRead("bad saved", B2));
	drive.push(RESET + " Scripted = 1; ScConfig = \"\"; ReadSettings(); " + dumpLines("no config"));
	// The last offsets read back after the window saved over them
	drive.push("Scripted = 1; ScConfig = " + q(B2) + "; LoHas = 0; ReadLastOffsets(); PsSay(\"offsets kept\", d2s(LoHas, 0) + \"|\" + LoFrom + \"|\" + d2s(LoRef, 0) + \"|\" + LoX[1] + \",\" + LoY[2] + \"|\" + LoSubX[1]);");
	// The operator's file: ImageJ's preferences folder, written with the defaults when there is none
	drive.push("PsSay(\"preferences\", replace(getDirectory(\"preferences\"), \"\\\\\\\\\", \"/\"));");
	drive.push(RESET + " Scripted = 0; ReadSettings(); " + dumpLines("operator first") + " PsSay(\"operator path\", SettingsPath);");
	drive.push(RESET + " Scripted = 0; ReadSettings(); " + dumpLines("operator again"));
	gone(PREFS_FILE);
	var S = runMacro(file, drive, TMP + "said " + lab + ".txt");

	for (var r2 = 0; r2 < CASES.length; r2++) {
		same(lab + "'s rule, " + CASES[r2][0] + " [" + CASES[r2][1] + "]", S["rule " + r2], CASES[r2][2]);
		var wantV = (CASES[r2][2] == "") ? nine(CASES[r2][1]) : (-77).toFixed(9);
		same(lab + "'s value read, " + CASES[r2][0] + " [" + CASES[r2][1] + "]", S["value " + r2], wantV);
	}
	for (var n2 = 0; n2 < NUM.length; n2++) same(lab + ": a setting's number " + NUM[n2][0], S["number " + n2], NUM[n2][1]);
	same(lab + ": a record line away from its default", S["line cutoff 3"], "  Structure score cutoff: 3 (default 5)|");
	same(lab + ": a record line at its default", S["line cutoff 5"], "  Structure score cutoff: 5|");
	same(lab + ": the search range's line", S["line range 50"], "  Search range: 50 px, as set on the channel screen (default 100 px)|");
	same(lab + ": the high-pass filter's line", S["line pass 1.5"], "  High-pass filter: 1.5 px (default 2 px)|");

	same(lab + ": Save, then read back by the program", S["saved"], want(TYPED));
	same(lab + ": the saved file named as the settings' source", S["saved from"], FA);
	same(lab + ": bad values read at their defaults", S["bad"], DEF9);
	same(lab + ": a file of bad values is still the source", S["bad from"], FB);
	same(lab + ": partly bad, as the window shows it", S["partly"], want({ OffsetSearchRange: "80", BackgroundFlattening: "2", STRUCTURE_MIN: "5", ShiftCandidateMargin: "2", AlignmentOutlierDistance: "2.5" }));
	same(lab + ": a file naming no setting: the defaults", S["offsets"] + "|" + S["offsets from"], DEF9 + "|the defaults");
	same(lab + ": no file in the config folder: the defaults", S["none"] + "|" + S["none from"], DEF9 + "|the defaults");
	same(lab + ": a harness writes no file", exists(FE), false);
	same(lab + ": the bad file saved by the window, read back", S["bad saved"], want({ OffsetSearchRange: "100", BackgroundFlattening: "2", STRUCTURE_MIN: "6", ShiftCandidateMargin: "2", AlignmentOutlierDistance: "5" }));
	same(lab + ": no config folder: the defaults", S["no config"] + "|" + S["no config from"], DEF9 + "|the defaults");
	same(lab + ": the last offsets still read after the window saved", S["offsets kept"], "1|C:/Data/Beads 2026/|1|3,4|2.875");
	// The folder: the window's file is the programs'
	same(lab + ": ImageJ's preferences folder, the window's and the program's", S["preferences"], PREFS);
	same(lab + ": the settings file, the window's and the program's", S["operator path"], PS.path({ name: NAME }));
	same(lab + ": with none, the program writes the defaults, the window's text for them byte for byte", exists(PREFS_FILE) ? readText(PREFS_FILE) : "none",
		PS.fileText("", PS.defaults(), NAME));
	same(lab + ": the operator's first run: the defaults, from the defaults", S["operator first"] + "|" + S["operator first from"], DEF9 + "|the defaults");
	same(lab + ": the next run reads the file written", S["operator again"] + "|" + S["operator again from"], DEF9 + "|" + PREFS_FILE);
	// The window opened on it, then saved, and the program reads it
	var T6 = PS.build({ name: NAME });
	same(lab + ": the window opens on the programs' file", T6.path, PREFS_FILE);
	T6.fields.OffsetSearchRange.setText("45");
	T6.fields.STRUCTURE_MIN.setText("2.5");
	same(lab + ": the window saves into ImageJ's preferences folder", PS.press(T6, "save"), "Saved");
	var S2 = runMacro(file, [RESET + " Scripted = 0; ReadSettings(); " + dumpLines("operator saved")], TMP + "said " + lab + " 2.txt");
	same(lab + ": the operator's next run reads the window's values", S2["operator saved"] + "|" + S2["operator saved from"],
		want({ OffsetSearchRange: "45", BackgroundFlattening: "2", STRUCTURE_MIN: "2.5", ShiftCandidateMargin: "2", AlignmentOutlierDistance: "5" }) + "|" + PREFS_FILE);
}

// ---- the first window: the button left of the bead button, opening without answering ----
try {
	var OS = eval(readText(DIR + "Shared scripts/Options sheet.js") + "\nOptionsSheet;");
	var launcher = readText(DIR + "SHOC image alignment.js");
	var cut = launcher.indexOf("\nvar QUIET = QuietConsole();");
	ok("the launcher's last lines are where this check looks", cut > 0);
	eval(launcher.substring(0, cut));
	var opened = [];
	var spec = FirstSpec({ count: 0, sampling: 0 }, function(owner) { opened.push("calculator"); }, function(owner) { opened.push(owner === TF.frame ? "settings over the first window" : "settings"); });
	var labels = [];
	for (var b = 0; b < spec.buttons.length; b++) labels.push(typeof spec.buttons[b] == "string" ? spec.buttons[b] : spec.buttons[b].label);
	same("the first window's bottom row", labels.join("|"), "Proceed|Cancel|Program settings|Calculate channel offset from beads");
	var TF = OS.build(spec);
	var bs = TF.buttons;
	var ps = bs[2], beads = bs[3];
	ok("Program settings and the bead button share the right side", ps.getParent() === beads.getParent() && ps.getParent() !== bs[0].getParent());
	var kids = ps.getParent().getComponents(), at1 = -1, at2 = -1;
	for (var kk = 0; kk < kids.length; kk++) { if (kids[kk] === ps) at1 = kk; if (kids[kk] === beads) at2 = kk; }
	ok("Program settings is left of the bead button", at1 >= 0 && at2 > at1);
	TF.frame.pack();
	ok("laid out, Program settings is left of the bead button", ps.getX() + ps.getWidth() <= beads.getX());
	ps.doClick();
	same("Program settings opens its window over the first window", opened.join(","), "settings over the first window");
	ok("Program settings answers nothing: the first window stays up as it was", TF.answer === null && ("" + TF.red.getText()).replace(/\s/g, "") == "");
	beads.doClick();
	ok("the bead button still answers the window", TF.answer !== null && ("" + TF.answer).indexOf("button=Calculate channel offset from beads") >= 0);
	TF.frame.dispose();
	var png1 = TMP + "first window.png";
	same("the first window drawn", "" + OS.picture(FirstSpec({ count: -1, sampling: 0 }, null, null), png1), "OK");
} catch (e) {
	ok("the first window: " + e, false);
}
// ---- the window drawn: at its defaults, and with a refused value ----
var png2 = TMP + "settings.png", png3 = TMP + "settings refused.png";
var beforeDraw = md5(FA);
same("Program settings drawn at its defaults", "" + PS.picture({ name: NAME, folder: E }, png2), "OK");
same("Program settings drawn with a refused value", "" + PS.picture({ name: NAME, folder: A, values: { BackgroundFlattening: "0.05" }, check: true }, png3), "OK");
same("drawing it writes nothing", md5(FA) + "," + exists(FE), beforeDraw + ",false");
var img2 = exists(png2) ? Packages.javax.imageio.ImageIO.read(new J.io.File(png2)) : null;
ok("its picture has a size", img2 != null && img2.getWidth() > 300 && img2.getHeight() > 200);

print(ENGINE + ": " + passed + " passed, " + failed + " failed");
