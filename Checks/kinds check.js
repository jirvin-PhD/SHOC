// Copyright (C) 2026 University of Rochester
// Licensed under the GNU General Public License v3.0 or later; see LICENSE.txt.
//
// BOTH KINDS CLEAR, IN DIFFERENT PLACES, verify.sh's kinds
// check. Runs Align many images.ijm whole but for its first calls (as time
// series check.js does; check_between holds Align single image.ijm's shared
// functions to the same text) through ImageJ's macro interpreter in this JVM,
// and drives its functions on measurements set here:
//   the rule (KindsApart): both kinds clear and more than 1.5 px apart, and
//     nothing else: one kind under the margin, either at the search edge, the
//     two within 1.5 px, exactly 1.5 px. A slot the structure gate stopped is
//     never under the rule (KindsApartSlot)
//   the folder (ReviewMeasure, KindsFolder, ReviewFields): a field under the
//     rule whose answer of the chosen kind is within 1.5 px of the median of
//     the folder's other clear answers keeps it and is not listed. One beyond
//     1.5 px is listed set to Do not align, even within the outlier distance.
//     With fewer than 3 clear answers there is no folder, and it is listed. A
//     field with one kind clear is as before
//   the recommendation: a field under the rule is clear by neither kind, so a
//     folder of such fields recommends neither alignment
//   the words: a series frame's reason (MatchWhyWords), the review's and the
//     choice's captions
// Run: java -cp <nashorn-core>;<asm jars>;<ij jar> org.openjdk.nashorn.tools.Shell
//   "kinds check.js" -- <Plugin folder/> <scratch folder/>
// The last line is PASS <n> ... or FAIL <n> .... ES5 for Nashorn and Rhino.

var args = arguments;
var dir = "" + args[0];
var tmp = "" + args[1];
var failures = [];
var passed = 0;

function read(p) { return "" + new java.lang.String(java.nio.file.Files.readAllBytes(java.nio.file.Paths.get(p)), "UTF-8"); }
function ok(what) { passed++; }
function no(what) { failures.push(what); print("  FAIL " + what); }
function same(what, got, want) {
	if (got === want) ok(what); else no(what + ": [" + got + "], not [" + want + "]");
}
function q(p) { return "\"" + p.replace(/\\/g, "/") + "\""; }

var saidFile = tmp + "kinds said.txt";
new java.io.File(saidFile)["delete"]();

// The program, all but its first calls, and the drive after it
var prog = read(dir + "Align many images.ijm");
var cut0 = prog.indexOf("\nCaRoot = ProgramRoot();\n"), endCall = "\nManyMain();\n", cut1 = prog.indexOf(endCall);
if (cut0 < 0 || cut1 < cut0) throw "Align many images.ijm's first calls are not where this check looks for them";
var body = prog.substring(0, cut0 + 1) + prog.substring(cut1 + endCall.length);

// A field of channel 2 (slot idx * 2 + 1): the maximum's x, y, margin, edge, then the minimum's
function field(idx, bx, by, bm, be, gx, gy, gm, ge) {
	return "KcField(" + [idx, bx, by, bm, be, gx, gy, gm, ge].join(", ") + ");";
}
// The listed fields and their presets, after the review's measure and pick
function review(name, mode) {
	return "ReviewMeasure(1, \"" + mode + "\"); kcShow = ReviewFields(1, AlignmentOutlierDistance); kcS = \"\";"
		+ " for (kcI = 0; kcI < kcShow.length; kcI++) kcS = kcS + d2s(kcShow[kcI], 0) + \":\" + d2s(ReviewPreset[kcI], 0) + \",\";"
		+ " KcSay(\"" + name + "\", kcS);";
}
function setup(n) {
	return "PathCount = " + n + "; ChannelsDetected = 2; ReferenceChannel = 1; AllocateRecommendations();"
		+ " for (kcI = 0; kcI < PathCount; kcI++) RecUsable[kcI] = 1;";
}

var drive = [
	"var KcSaid = \"\";",
	// The rule, field by field: (maximum) then (minimum), each x, y, margin, edge
	"KcSay(\"apart\", d2s(KindsApart(0, 3, 8, 5, 0, 4, -1, 0), 0));",
	"KcSay(\"within\", d2s(KindsApart(0, 3, -1, 1, 0, 4, -1, 0), 0));",
	"KcSay(\"exactly 1.5\", d2s(KindsApart(0, 3, 0.5, 0, 0, 4, -1, 0), 0));",
	"KcSay(\"just over\", d2s(KindsApart(0, 3, 0.6, 0, 0, 4, -1, 0), 0));",
	"KcSay(\"maximum unclear\", d2s(KindsApart(0, 1.9, 8, 5, 0, 4, -1, 0), 0));",
	"KcSay(\"minimum unclear\", d2s(KindsApart(0, 3, 8, 5, 0, 1.2, -1, 0), 0));",
	"KcSay(\"maximum at the edge\", d2s(KindsApart(1, 3, 100, 5, 0, 4, -1, 0), 0));",
	"KcSay(\"minimum at the edge\", d2s(KindsApart(0, 3, 8, 5, 1, 4, 100, 0), 0));",
	"KcSay(\"margin at 2.0\", d2s(KindsApart(0, 2.0, 8, 5, 0, 2.0, -1, 0), 0));",
	// The slot: the structure gate first
	setup(1),
	field(0, 8, 5, 3, 0, -1, 0, 4, 0),
	"KcSay(\"slot apart\", d2s(KindsApartSlot(1), 0));",
	"RecGate[1] = \"Too little structure\"; KcSay(\"slot gated\", d2s(KindsApartSlot(1), 0)); RecGate[1] = \"\";",
	// The folder, the minimum chosen. Fields 0-3 one clear minimum at (-1, 0), the maximum not clear
	setup(9),
	field(0, 5, 7, 1.1, 0, -1, 0, 4, 0),
	field(1, 4, 12, 1.2, 0, -1, 0, 5, 0),
	field(2, 4, -11, 1.1, 0, -1, 0, 3, 0),
	field(3, -13, 10, 1.1, 0, -1, 0, 3.5, 0),
	// 4: both clear, apart, its minimum on the folder's: kept, not listed
	field(4, 8, 5, 2.4, 0, -1, 0, 4, 0),
	// 5: both clear, apart, its minimum 9 px off: listed, Do not align (the outlier distance lists it too)
	field(5, -1, 0, 2.5, 0, 6, 6, 3, 0),
	// 6: both clear, apart, its minimum 1.41 px from the folder's: kept
	field(6, 9, 9, 2.2, 0, 0, -1, 3, 0),
	// 7: one kind clear, 4 px off: within the outlier distance, as before not listed
	field(7, 5, 5, 1.1, 0, 3, 0, 3, 0),
	// 8: both clear, apart, its minimum 3 px off: within the outlier distance, but beyond 1.5 px of the folder: listed
	field(8, -1, 0, 2.3, 0, 2, 0, 3, 0),
	review("folder", "gaps"),
	"KcSay(\"folder caption\", replace(ReviewCaption(6, 6, 3, 0, KindsApartSlot(11)), \"\\n\", \"|\"));",
	// No folder: two clear answers only. The field under the rule is listed, though it sits on them
	setup(4),
	field(0, 5, 7, 1.1, 0, -1, 0, 4, 0),
	field(1, 4, 12, 1.2, 0, -1, 0, 5, 0),
	field(2, 8, 5, 2.4, 0, -1, 0, 4, 0),
	field(3, 6, 6, 1.1, 0, 7, 3, 1.3, 0),
	review("no folder", "gaps"),
	// The maximum chosen: one kind clear everywhere, nothing under the rule, as before
	setup(6),
	field(0, -1, 0, 5, 0, 5, 7, 1.1, 0),
	field(1, -1, 0, 6, 0, 4, 12, 1.2, 0),
	field(2, -1, 0, 8, 0, 4, -11, 1.1, 0),
	field(3, -2, 0, 4, 0, -13, 10, 1.1, 0),
	field(4, -1, 0, 4, 0, -3, -8, 1.4, 0),
	field(5, 9, 0, 3, 0, 5, -5, 1.0, 0),
	review("one kind", "bright"),
	// The recommendation: five fields each under the rule: clear by neither kind
	setup(5),
	field(0, 8, 5, 2.4, 0, -1, 0, 4, 0),
	field(1, -12, 6, 2.4, 0, -1, 1, 2.8, 0),
	field(2, -1, 11, 2.3, 0, -1, 0, 2.4, 0),
	field(3, 1, 8, 2.3, 0, -1, 0, 2.6, 0),
	field(4, -4, 8, 2.4, 0, -1, -1, 2.7, 0),
	"Recommendation(1); KcSay(\"recommendation\", RecoMode);",
	// The words
	"KcSay(\"frame words\", MatchWhyWords(MATCH_KINDS));",
	"KcSay(\"two words\", MatchWhyWords(MATCH_TWO));",
	"KcSay(\"choice caption\", ChoiceCaption(3, 0, 1));",
	"KcSay(\"choice caption unclear\", ChoiceCaption(1.2, 0, 1));",
	"KcSay(\"choice caption clear\", ChoiceCaption(3, 0, 0));",
	"File.saveString(KcSaid, " + q(saidFile) + ");"
];
var helpers = "function KcSay(kySaid, kyValue) {\n\tKcSaid = KcSaid + kySaid + \"=\" + kyValue + \"\\n\";\n\tFile.saveString(KcSaid, " + q(saidFile) + ");\n}\n"
	+ "function KcField(kfI, kfBx, kfBy, kfBm, kfBe, kfGx, kfGy, kfGm, kfGe) {\n"
	+ "\tkfS = kfI * ChannelsDetected + 1;\n"
	+ "\tRecGate[kfS] = \"\";\n"
	+ "\tRecBx[kfS] = kfBx; RecBy[kfS] = kfBy; RecBm[kfS] = kfBm; RecBe[kfS] = kfBe; RecBsx[kfS] = kfBx; RecBsy[kfS] = kfBy;\n"
	+ "\tRecGx[kfS] = kfGx; RecGy[kfS] = kfGy; RecGm[kfS] = kfGm; RecGe[kfS] = kfGe; RecGsx[kfS] = kfGx; RecGsy[kfS] = kfGy;\n"
	+ "\tRecBq[kfS] = 10; RecGq[kfS] = 10;\n"
	+ "}\n";
var interp = new Packages.ij.macro.Interpreter();
interp.setIgnoreErrors(true);
try {
	interp.run(body + "\n" + drive.join("\n") + "\n" + helpers);
} catch (e) {
	no("the macro stopped: " + e);
}
var err = interp.getErrorMessage();
if (err != null && ("" + err) != "") no("the macro stopped: " + err);
var S = {};
if (new java.io.File(saidFile).isFile()) {
	var lines = read(saidFile).split("\n");
	for (var L = 0; L < lines.length; L++) {
		var k = lines[L].indexOf("=");
		if (k > 0) S[lines[L].substring(0, k)] = lines[L].substring(k + 1);
	}
} else {
	no("the macro wrote nothing");
}

same("both kinds clear, 9.4 px apart: under the rule", S["apart"], "1");
same("both kinds clear, 1 px apart: not", S["within"], "0");
same("both kinds clear, exactly 1.5 px apart: not", S["exactly 1.5"], "0");
same("both kinds clear, 1.6 px apart: under the rule", S["just over"], "1");
same("the maximum under the margin: not", S["maximum unclear"], "0");
same("the minimum under the margin: not", S["minimum unclear"], "0");
same("the maximum at the search edge: not", S["maximum at the edge"], "0");
same("the minimum at the search edge: not", S["minimum at the edge"], "0");
same("both margins at 2.0 exactly: under the rule", S["margin at 2.0"], "1");
same("a measured slot under the rule", S["slot apart"], "1");
same("a slot the structure gate stopped: never", S["slot gated"], "0");
same("the folder: field 4 kept, field 5 (9 px off) and field 8 (3 px off) listed set to Do not align, field 6 (1.41 px) kept, field 7 (one kind clear, 4 px) not listed",
	S["folder"], "5:2,8:2,");
same("the review caption of a field under the rule", S["folder caption"], "9.2 px from the median|Both matches clear, but they disagree");
same("no folder (2 clear answers): the field under the rule listed set to Do not align, beside the unclear field 3 as before", S["no folder"], "3:2,2:2,");
same("one kind clear everywhere: only the outlier, kept as before", S["one kind"], "5:0,");
same("five fields under the rule: neither alignment recommended", S["recommendation"], "none");
same("a series frame's reason", S["frame words"], "both kinds clear, in different places");
same("two likely shifts' reason unchanged", S["two words"], "two likely shifts");
same("the choice caption of a clear answer under the rule", S["choice caption"], "Both matches clear, but they disagree");
same("the choice caption of an unclear answer stays two likely shifts", S["choice caption unclear"], "Multiple possible shifts");
same("the choice caption of a clear answer not under the rule", S["choice caption clear"], "");

if (failures.length === 0) print("PASS " + passed + " kinds checks");
else print("FAIL " + failures.length + " of " + (passed + failures.length) + " kinds checks");
