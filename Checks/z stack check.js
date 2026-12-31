// Copyright (C) 2026 University of Rochester
// Licensed under the GNU General Public License v3.0 or later; see LICENSE.txt.
//
// Z STACKS, verify.sh's zstacks check. Runs the programs' own
// functions, taken from Align many images.ijm by name as verify.sh's
// split_functions takes them (check_between holds Align single image.ijm's to
// the same text), through ImageJ's macro interpreter in this JVM:
//   the refusals: in a run of one kind the other kinds are skipped, a z
//     stack over time among them
//   the slice picked, on stacks made here: every per-slice score equals this
//     file's own Find Edges (ImageJ's 3 x 3 Sobel, edges repeated), squared,
//     its mean; each channel's sharpest slice is its own highest; the slice
//     taken is the highest sum of each scored channel's scores divided by its
//     highest; a channel not marked is not scored; a tie takes the lower slice
//   the plane cut: "Original Image" becomes that slice, every channel, and the
//     stack is closed
//   the words and columns: the read-back line, the step, the channel list and
//     a shifts row's z stack columns, the slice measured blank for an image
//     not assessed
// Run: java -cp <nashorn-core>;<asm jars>;<ij jar> org.openjdk.nashorn.tools.Shell
//   "z stack check.js" -- <Plugin folder/> <scratch folder/>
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

// A function's text as verify.sh's split_functions takes it
function fn(text, name) {
	var lines = text.split("\n");
	for (var i = 0; i < lines.length; i++) {
		if (lines[i].indexOf("function " + name + "(") !== 0) continue;
		var out = [];
		for (var j = i; j < lines.length; j++) {
			out.push(lines[j]);
			if (lines[j].charAt(0) == "}") break;
		}
		return out.join("\n");
	}
	throw "Align many images.ijm defines no function " + name;
}
function constant(text, name) {
	var lines = text.split("\n");
	for (var i = 0; i < lines.length; i++) {
		var t = lines[i].replace(/^\s+/, "");
		if (t.indexOf("var " + name + " = ") === 0) return t;
	}
	throw "Align many images.ijm declares no " + name;
}

// One plane of a made stack: a pattern whose gradient energy grows with amp
function plane(w, h, amp, phase) {
	var px = [];
	for (var y = 0; y < h; y++) {
		for (var x = 0; x < w; x++) {
			var v = 2000 + amp * (Math.sin(0.9 * x + 0.3 * y + phase) + 0.5 * Math.cos(0.4 * x - 1.1 * y + 2 * phase));
			px.push(Math.max(0, Math.min(65535, Math.round(v))));
		}
	}
	return px;
}

// A 16-bit ImageJ TIFF hyperstack, planes[c][z] each w * h values, saved at path
function stackFile(path, w, h, planes) {
	var nc = planes.length, nz = planes[0].length;
	var st = new Packages.ij.ImageStack(w, h);
	for (var z = 0; z < nz; z++) {
		for (var c = 0; c < nc; c++) {
			var ip = new Packages.ij.process.ShortProcessor(w, h);
			var a = planes[c][z];
			for (var i = 0; i < a.length; i++) ip.set(i % w, Math.floor(i / w), a[i]);
			st.addSlice("", ip);
		}
	}
	var imp = new Packages.ij.ImagePlus("made", st);
	imp.setDimensions(nc, nz, 1);
	imp.setOpenAsHyperStack(true);
	imp = new Packages.ij.CompositeImage(imp, Packages.ij.CompositeImage.COMPOSITE);
	new Packages.ij.io.FileSaver(imp).saveAsTiff(path);
}

// ImageJ's Find Edges on a float plane (3 x 3 Sobel, the edge pixels repeated), squared, its mean
function score(a, w, h) {
	function at(x, y) {
		x = Math.max(0, Math.min(w - 1, x));
		y = Math.max(0, Math.min(h - 1, y));
		return a[y * w + x];
	}
	var sum = 0;
	for (var y = 0; y < h; y++) {
		for (var x = 0; x < w; x++) {
			var p1 = at(x - 1, y - 1), p2 = at(x, y - 1), p3 = at(x + 1, y - 1);
			var p4 = at(x - 1, y), p6 = at(x + 1, y);
			var p7 = at(x - 1, y + 1), p8 = at(x, y + 1), p9 = at(x + 1, y + 1);
			var s1 = p1 + 2 * p2 + p3 - p7 - 2 * p8 - p9;
			var s2 = p1 + 2 * p4 + p7 - p3 - 2 * p6 - p9;
			sum += s1 * s1 + s2 * s2;
		}
	}
	return sum / (w * h);
}

var prog = read(dir + "Align many images.ijm");
var NAMES = ["KindRefusal", "AllocateSlices", "SharpestSlice", "SharpestInFrame", "SliceChannels", "SlicePlane",
	"StepText", "StackWords", "KindSentence", "SliceMeasuredWords", "SliceSetWords", "SharpestWords", "StackColumns", "CountCell",
	"CorrectableChannel", "ChannelIsBrightfield", "ChannelWords", "ActualChannel", "SetChannelPositions"];
var funcs = [];
for (var n = 0; n < NAMES.length; n++) funcs.push(fn(prog, NAMES[n]));
var head = [constant(prog, "SHIFTS_Z_COLUMNS"), "var KindWanted = -1;", "var StackRun = 0;", "var StackSlices = 0;", "var ZStepUm = 0;",
	"var KindLine = \"\";", "var SeriesFrames = 0;", "var SeriesRun = 0;", "var ImageWords = \"the representative image\";", "var RecSlices;", "var RecSliceAt;", "var RecSliceSet;", "var RecSharpest;",
	"var SliceScores;", "var RecSliceLo;", "var RecSliceHi;", "var FrameSliceIdx = -1;", "var FrameSliceKey = \"\";", "var PathCount = 1;", "var ChannelsDetected = 3;", "var CorrectedChannel;", "var ReferenceChannel = 0;", "var DriftOnly = 0;",
	"var ChannelUsed;", "var BrightfieldChannels = \",\";", "var ChannelNames;", "var Said = \"\";",
	"var OffsetKind = \"random\";", "var RecUsable;", "var channelPosition;"];
// Each answer the macro gives, one line "name=value"
var say = "function Say(syName, syValue) {\n\tSaid = Said + syName + \"=\" + syValue + \"\\n\";\n}\n";
function q(p) { return "\"" + p.replace(/\\/g, "/") + "\""; }

// The stacks: A, three channels of nine slices, channels 1 and 2 peaking at
// slices 3 and 7, channel 3 brightfield with the sharpest slice of all at 9.
// B, two channels of six slices whose slices 2 and 5 are the same and the
// sharpest: a tie
var W = 64, H = 48;
var peak = [3, 7, 9], A = [[], [], []];
for (var c = 0; c < 3; c++) {
	for (var z = 1; z <= 9; z++) {
		var amp = (c == 2) ? 50 + 4000 * Math.exp(-Math.pow((z - 9) / 2, 2)) : 40 + 600 * (c + 1) * Math.exp(-Math.pow((z - peak[c]) / 4, 2));
		A[c].push(plane(W, H, amp, c));
	}
}
var B = [[], []];
for (var c2 = 0; c2 < 2; c2++) {
	for (var z2 = 1; z2 <= 6; z2++) B[c2].push(plane(W, H, (z2 == 2 || z2 == 5) ? 900 : 60 * z2, c2));
}
var fileA = tmp + "z check A.tif", fileB = tmp + "z check B.tif", fileP = tmp + "z check plane.tif", saidFile = tmp + "z check said.txt";
// Stack A with channel 1 left out and the gap closed, as FluoroMAP converts it
var fileG = tmp + "z check gap.tif";
stackFile(fileA, W, H, A);
stackFile(fileB, W, H, B);
stackFile(fileG, W, H, [A[1], A[2]]);
new java.io.File(saidFile)["delete"]();
new java.io.File(fileP)["delete"]();

var drive = [
	"setBatchMode(true);",
	"KindWanted = -1;",
	"Say(\"any 1\", KindRefusal(1, 1));",
	"Say(\"any 34\", KindRefusal(34, 1));",
	"KindWanted = 0;",
	"Say(\"flat 1\", KindRefusal(1, 1));",
	"Say(\"flat 34\", KindRefusal(34, 1));",
	"KindWanted = 1;",
	"StackSlices = 34;",
	"Say(\"z 20\", KindRefusal(20, 1));",
	"Say(\"z 1\", KindRefusal(1, 1));",
	"Say(\"z 34 12\", KindRefusal(34, 12));",
	"Say(\"step 0.2\", StepText(0.2));",
	"Say(\"step 2\", StepText(2));",
	"Say(\"step 0.25\", StepText(0.25));",
	"Say(\"step 0.1234\", StepText(0.1234));",
	"ZStepUm = 0.2;",
	"Say(\"words 34\", StackWords(34, \"um\"));",
	"Say(\"words 1\", StackWords(1, \"um\"));",
	"ZStepUm = 0;",
	"Say(\"words none\", StackWords(34, \"um\"));",
	"ZStepUm = 2;",
	"KindLine = StackWords(34, \"um\");",
	"Say(\"sentence\", KindSentence());",
	"Say(\"set 12\", SliceSetWords(\",1,2,\"));",
	"Say(\"set 123\", SliceSetWords(\",1,2,3,\"));",
	"Say(\"set 2\", SliceSetWords(\",2,\"));",
	// The channels scored: none marked (the sample), then marked and the reference
	"ChannelsDetected = 3;",
	"PathCount = 2;",
	"AllocateSlices();",
	"ChannelUsed = newArray(1, 1, 1);",
	"BrightfieldChannels = \",3,\";",
	"ChannelNames = newArray(\"DAPI\", \"GFP\", \"BF\");",
	"CorrectedChannel = newArray(0, 0, 0);",
	"Say(\"channels unmarked\", SliceChannels());",
	"CorrectedChannel = newArray(0, 0, 1);",
	"ReferenceChannel = 1;",
	"Say(\"channels 3 onto 1\", SliceChannels());",
	"CorrectedChannel = newArray(0, 1, 0);",
	"Say(\"channels 2 onto 1\", SliceChannels());",
	// Drift correction alone: the reference channel alone
	"DriftOnly = 1;",
	"ReferenceChannel = 2;",
	"Say(\"channels drift alone\", SliceChannels());",
	"DriftOnly = 0;",
	"ReferenceChannel = 1;",
	// Stack A: the pick over channels 1 and 2, the scores, each channel's sharpest
	"open(" + q(fileA) + ");",
	"rename(\"Original Image\");",
	// Each channel's plane, as OpenIndex sets it before the slice is picked
	"SetChannelPositions();",
	"a = SharpestSlice(0);",
	"Say(\"A pick\", a);",
	"s = \"\"; for (i = 0; i < SliceScores.length; i++) s = s + d2s(SliceScores[i], 9) + \";\";",
	"Say(\"A scores\", s);",
	"Say(\"A sharpest\", d2s(RecSharpest[0], 0) + \",\" + d2s(RecSharpest[1], 0) + \",\" + d2s(RecSharpest[2], 0));",
	"Say(\"A words\", SharpestWords(0));",
	"Say(\"A measured\", SliceMeasuredWords(0));",
	"RecSliceAt[0] = 0;",
	// The plane cut
	"SlicePlane(0);",
	"getDimensions(pw, ph, pc, pz, pt);",
	"Say(\"plane dims\", d2s(pc, 0) + \",\" + d2s(pz, 0) + \",\" + d2s(pt, 0) + \",\" + getTitle() + \",\" + d2s(nImages, 0));",
	"saveAs(\"Tiff\", " + q(fileP) + ");",
	"close(\"*\");",
	// The columns: image 1 measured, image 2 not assessed
	"RecUsable = newArray(1, 0);",
	"StackRun = 0;",
	"Say(\"columns flat\", StackColumns(0));",
	"StackRun = 1;",
	"Say(\"columns z\", StackColumns(0));",
	"Say(\"columns none\", StackColumns(1));",
	// An image not assessed: its slices kept, no slice measured. Apply offset assesses none, and keeps the slice it read
	"RecSlices[1] = 9;",
	"RecSliceAt[1] = 4;",
	"Say(\"columns not assessed\", StackColumns(1));",
	"OffsetKind = \"apply\";",
	"Say(\"columns apply\", StackColumns(1));",
	"OffsetKind = \"random\";",
	"RecSlices[1] = 0;",
	"RecSliceAt[1] = 0;",
	// Stack B: the tie
	"ChannelsDetected = 2;",
	"PathCount = 1;",
	"AllocateSlices();",
	"ChannelUsed = newArray(1, 1);",
	"BrightfieldChannels = \",\";",
	"CorrectedChannel = newArray(0, 1);",
	"ReferenceChannel = 1;",
	"open(" + q(fileB) + ");",
	"SetChannelPositions();",
	"Say(\"B pick\", SharpestSlice(0));",
	"close(\"*\");",
	// FluoroMAP's case. Channel 1 left out of the file, so channel 2 is plane 1 and channel 3
	// plane 2: the same scores and pick as the whole stack over the same channels
	"ChannelsDetected = 3;",
	"PathCount = 2;",
	"AllocateSlices();",
	"ChannelUsed = newArray(1, 1, 1);",
	"BrightfieldChannels = \",3,\";",
	"CorrectedChannel = newArray(0, 0, 1);",
	"ReferenceChannel = 2;",
	"open(" + q(fileA) + "); rename(\"Original Image\"); SetChannelPositions();",
	"Say(\"whole 23 pick\", SharpestSlice(0));",
	"s = \"\"; for (i = 0; i < SliceScores.length; i++) s = s + d2s(SliceScores[i], 9) + \";\"; Say(\"whole 23 scores\", s);",
	"Say(\"whole 23 sharpest\", d2s(RecSharpest[0], 0) + \",\" + d2s(RecSharpest[1], 0) + \",\" + d2s(RecSharpest[2], 0));",
	"close(\"*\");",
	"open(" + q(fileG) + "); rename(\"Original Image\");",
	"channelPosition = newArray(0, 1, 2);",
	"Say(\"gap pick\", SharpestSlice(1));",
	"s = \"\"; for (i = 0; i < SliceScores.length; i++) s = s + d2s(SliceScores[i], 9) + \";\"; Say(\"gap scores\", s);",
	"Say(\"gap sharpest\", d2s(RecSharpest[3], 0) + \",\" + d2s(RecSharpest[4], 0) + \",\" + d2s(RecSharpest[5], 0));",
	"close(\"*\");",
	"File.saveString(Said, " + q(saidFile) + ");"
];
var interp = new Packages.ij.macro.Interpreter();
interp.setIgnoreErrors(true);
interp.run(head.join("\n") + "\n" + drive.join("\n") + "\n" + say + funcs.join("\n\n") + "\n");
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

// The refusals
same("any kind: flat taken", S["any 1"], "");
same("any kind: z taken", S["any 34"], "");
same("a run of flat images takes a flat one", S["flat 1"], "");
same("a run of flat images skips a z stack", S["flat 34"], "Has 34 z slices, the representative image has none");
same("a run of z stacks takes another depth", S["z 20"], "");
same("a run of z stacks skips a flat image", S["z 1"], "Has no z slices, the representative image has 34");
same("a run of z stacks skips a z stack over time", S["z 34 12"], "Has 12 frames, the representative image has one");
// The words
same("step 0.2", S["step 0.2"], "0.2");
same("step 2", S["step 2"], "2");
same("step 0.25", S["step 0.25"], "0.25");
same("step to the thousandth", S["step 0.1234"], "0.123");
same("the read-back line", S["words 34"], "z stack, 34 slices 0.2 um apart");
same("no read-back line for a flat image", S["words 1"], "");
same("a step not stated", S["words none"], "z stack, 34 slices, their spacing not stated");
same("the representative's sentence", S["sentence"], "The representative image is a z stack, 34 slices 2 um apart");
same("two channels in words", S["set 12"], "channels 1 and 2");
same("three channels in words", S["set 123"], "channels 1, 2 and 3");
same("one channel in words", S["set 2"], "channel 2");
// The channels scored
same("before any is marked: every channel that can be aligned", S["channels unmarked"], ",1,2,");
same("marked and the reference", S["channels 3 onto 1"], ",1,3,");
same("marked and the reference, brightfield left out", S["channels 2 onto 1"], ",1,2,");
same("Drift correction alone: the reference alone", S["channels drift alone"], ",2,");

// Stack A, every score against this file's own Find Edges, and the pick
var nz = 9, want = [], top = [0, 0, 0], topAt = [0, 0, 0];
for (var c3 = 0; c3 < 3; c3++) {
	for (var z3 = 0; z3 < nz; z3++) {
		var sc = (c3 < 2) ? score(A[c3][z3], W, H) : 0;
		want.push(sc);
		if (sc > top[c3]) { top[c3] = sc; topAt[c3] = z3 + 1; }
	}
}
var got = (S["A scores"] || "").split(";"), worst = 0;
for (var g = 0; g < want.length; g++) {
	var gv = parseFloat(got[g]);
	var rel = (want[g] === 0) ? Math.abs(gv) : Math.abs(gv - want[g]) / want[g];
	if (!(rel <= worst)) worst = isNaN(rel) ? 1 : rel;
}
if (worst < 1e-5) ok("scores"); else no("a slice score differs from Find Edges squared, its mean, by " + worst + " of its value");
var best = 1, bestSum = -1;
for (var z4 = 0; z4 < nz; z4++) {
	var sum = want[z4] / top[0] + want[nz + z4] / top[1];
	if (sum > bestSum) { bestSum = sum; best = z4 + 1; }
}
same("the slice of the highest sum, channels 1 and 2 (" + best + ")", S["A pick"], "" + best);
if (best == 3 || best == 7) no("the made stack's pick sits on one channel's peak, so the sum is not tested");
same("each channel's sharpest, the brightfield channel not scored", S["A sharpest"], topAt[0] + "," + topAt[1] + ",0");
same("the sharpest slices in words", S["A words"], "Channel 1 (DAPI) " + topAt[0] + ", Channel 2 (GFP) " + topAt[1]);
same("the result screen's line", S["A measured"], "Measured on slice " + best + " of 9, the sharpest");
same("the tie takes the lower slice", S["B pick"], "2");

// The plane cut: one slice, every channel, the stack closed, the pixels the slice's
same("the plane: 3 channels, 1 slice, 1 frame, named Original Image, the only image", S["plane dims"], "3,1,1,Original Image,1");
var pimp = new java.io.File(fileP).isFile() ? Packages.ij.IJ.openImage(fileP) : null;
if (pimp == null) {
	no("the plane was not saved");
} else {
	var diff = 0;
	for (var c5 = 0; c5 < 3; c5++) {
		var ip = pimp.getStack().getProcessor(c5 + 1);
		var src = A[c5][best - 1];
		for (var i5 = 0; i5 < src.length; i5++) if (ip.get(i5 % W, Math.floor(i5 / W)) != src[i5]) diff++;
	}
	if (diff === 0) ok("plane pixels"); else no("the plane's pixels differ from slice " + best + "'s in " + diff + " places");
	pimp.close();
}

// The columns
same("no z columns in a run of flat images", S["columns flat"], "");
same("a z stack's columns: its slices and the slice measured", S["columns z"], ",9," + best);
same("an image not measured has empty cells", S["columns none"], ",,");
same("an image not assessed has its slices and no slice measured", S["columns not assessed"], ",9,");
same("with Apply offset the slice read is kept, nothing being assessed", S["columns apply"], ",9,4");
same("the columns' names, no sharpest slice column", constant(prog, "SHIFTS_Z_COLUMNS"), "var SHIFTS_Z_COLUMNS = \",Slices,Slice_Measured\";");

// A channel left out of the file, the gap closed, as FluoroMAP converts it
same("a channel left out: the pick the whole stack's over the same channels", S["gap pick"], S["whole 23 pick"]);
same("a channel left out: every score the whole stack's, each channel read at its own plane", S["gap scores"], S["whole 23 scores"]);
same("a channel left out: each channel's sharpest the whole stack's, the one left out not scored", S["gap sharpest"], S["whole 23 sharpest"]);
if (!S["whole 23 sharpest"] || S["whole 23 sharpest"].split(",")[2] == "0") no("the whole stack's channel 3 was not scored, so the gap is not tested");

var made = [fileA, fileB, fileG, fileP, saidFile];
for (var m = 0; m < made.length; m++) new java.io.File(made[m])["delete"]();
if (failures.length === 0) print("PASS " + passed + " checks: z stacks taken, the other kinds skipped, every slice score Find Edges squared, the pick the highest scaled sum (the lower on a tie), the plane cut whole, the words and columns as written");
else print("FAIL " + failures.length + " of " + (passed + failures.length) + " checks (above)");
java.lang.System.exit(0);
