// Copyright (C) 2026 University of Rochester
// Licensed under the GNU General Public License v3.0 or later; see LICENSE.txt.
//
// Z STACKS OVER TIME, verify.sh's zt check. Runs Align many
// images.ijm whole but for its first calls (check_between holds Align single
// image.ijm's shared functions to the same text) through ImageJ's macro
// interpreter in this JVM, with Single image's StackRecordOne beside it, and
// drives its functions:
//   the kinds: a run of z stacks over time takes one and skips a time series,
//     a z stack and a flat image, each in words. A run of time series, z
//     stacks or flat images skips a z stack over time. Any kind takes one
//   the words: the read-back line with and without a step and an interval,
//     the sentence, the noun the operator lines use, the result screen's line
//     with the slices the frames were measured on, every frame on one slice,
//     and frame 1 alone
//   the plane cut, as OpenIndex makes it (SlicePlane, then FramePlane):
//     "Original Image" frame 1's sharpest slice, every channel, pixel for
//     pixel, and "_TSeries" the whole series kept beside it, or closed when
//     not kept. One channel the same
//   each frame's pick (SeriesSlices, FrameSlice) on z stacks over time made
//     here, two channels, five slices, five frames, whose sharp content moves
//     along z by known whole slices: every frame picked on the slice its
//     content is on, frame 1's the slice it was measured on, the range kept,
//     nothing picked again over the same channels, picked again for another
//     image or other channels, and slice 1 in every frame of a series of one
//     slice
//   the matches on those picks: the content moved by a known whole drift in
//     each frame, channel 2 further by its own known whole shift. The drift
//     and each frame's channels are found to the pixel, the same on the whole
//     image (Many images' pass B, Apply offset) as on the series kept beside
//     frame 1 (Per-image offset), and with Keep drift the channels still
//     matched on each frame's own slice. Frame 1's slice held in every frame
//     instead misses every frame whose content moved along z
//   Frame drift.csv: its last column the slice each frame was measured on
//   the memory: ImageNeedBytes' terms, a series kept whole while its frames
//     are matched, each large array counted as G1 holds it at the region
//     the programs read, that region the one this Java reports
//   the records: StackRecordMany's lines in a run of z stacks over time, and
//     StackRecordOne's for one, for Per-image, Calculate and Apply offset and
//     Keep drift, one channel, every frame on one slice and frame 1 alone, and
//     SeriesRecordMany leaving the Kind line to them
// The correlation is the compiled one in the helpers jar, loaded as the
// programs load it (CorrelationLoad).
// Run: java -cp <nashorn-core>;<asm jars>;<ij jar>;<helpers jar>;<groovy jar>;<jtransforms jar>
//   org.openjdk.nashorn.tools.Shell "zt check.js" -- <Plugin folder/> <scratch folder/>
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
function constant(text, name) {
	var lines = text.split("\n");
	for (var i = 0; i < lines.length; i++) {
		var t = lines[i].replace(/^\s+/, "");
		if (t.indexOf("var " + name + " = ") === 0) return t;
	}
	throw "Align many images.ijm declares no " + name;
}
function constantValue(text, name) {
	var t = constant(text, name);
	return t.substring(t.indexOf("=") + 1).replace(/;\s*$/, "").replace(/^\s+|\s+$/g, "");
}

// A seeded generator (Park and Miller), so the made images are the same each run
var seed = 20261206;
function rand() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
function gauss() {
	var u = Math.max(rand(), 1e-12), v = rand();
	return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
function clamp(v) { return Math.max(0, Math.min(65535, Math.round(v))); }

// A canvas of n blobs on 400, their sizes between s0 and s1 px and heights
// between a0 and a1, m px wider than a w x h frame on each side
function canvas(w, h, m, n, s0, s1, a0, a1) {
	var cw = w + 2 * m, ch = h + 2 * m, a = [];
	for (var i = 0; i < cw * ch; i++) a.push(400);
	for (var k = 0; k < n; k++) {
		var bx = rand() * cw, by = rand() * ch, s = s0 + (s1 - s0) * rand(), amp = a0 + (a1 - a0) * rand(), r = Math.ceil(3 * s);
		for (var y = Math.max(0, Math.floor(by - r)); y <= Math.min(ch - 1, Math.ceil(by + r)); y++) {
			for (var x = Math.max(0, Math.floor(bx - r)); x <= Math.min(cw - 1, Math.ceil(bx + r)); x++) {
				a[y * cw + x] += amp * Math.exp(-((x - bx) * (x - bx) + (y - by) * (y - by)) / (2 * s * s));
			}
		}
	}
	return { w: cw, a: a };
}
// A frame of the canvas, its content moved dx right and dy down, noise added
function frame(cv, w, h, m, dx, dy) {
	var px = [];
	for (var y = 0; y < h; y++) {
		for (var x = 0; x < w; x++) px.push(clamp(cv.a[(y + m - dy) * cv.w + (x + m - dx)] + 15 * gauss()));
	}
	return px;
}

// A 16-bit ImageJ TIFF hyperstack, planes[c][z][t] each w * h values
function hyperFile(path, w, h, planes) {
	var nc = planes.length, nz = planes[0].length, nt = planes[0][0].length;
	var st = new Packages.ij.ImageStack(w, h);
	for (var t = 0; t < nt; t++) {
		for (var z = 0; z < nz; z++) {
			for (var c = 0; c < nc; c++) {
				var a = planes[c][z][t], sp = Packages.java.lang.reflect.Array.newInstance(java.lang.Short.TYPE, w * h);
				for (var i = 0; i < a.length; i++) sp[i] = (a[i] > 32767) ? a[i] - 65536 : a[i];
				st.addSlice("", new Packages.ij.process.ShortProcessor(w, h, sp, null));
			}
		}
	}
	var imp = new Packages.ij.ImagePlus("made", st);
	imp.setDimensions(nc, nz, nt);
	imp.setOpenAsHyperStack(true);
	if (nc > 1) imp = new Packages.ij.CompositeImage(imp, Packages.ij.CompositeImage.COMPOSITE);
	new Packages.ij.io.FileSaver(imp).saveAsTiff(path);
}
// How many pixels of a saved C x 1 x T image differ from planes[c][z][t] over the frames given
function pixelsDiffer(path, planes, z, frames) {
	var imp = Packages.ij.IJ.openImage(path);
	if (imp == null) return -1;
	var diff = 0, w = imp.getWidth(), nc = planes.length, st = imp.getStack();
	if (imp.getNChannels() != nc || imp.getNSlices() != 1 || imp.getNFrames() != frames.length) { imp.close(); return -2; }
	for (var k = 0; k < frames.length; k++) {
		for (var c = 0; c < nc; c++) {
			var ip = st.getProcessor(k * nc + c + 1), src = planes[c][z][frames[k]];
			for (var i = 0; i < src.length; i++) if (ip.get(i % w, Math.floor(i / w)) != src[i]) diff++;
		}
	}
	imp.close();
	return diff;
}


// The made z stacks over time: two channels, five slices, five frames, 192
// x 192. In frame t the field's sharp content, canvas A, is on slice AT[t]:
// it drifts along z by known whole slices, frame 1's on slice 3. Canvas A is
// moved by DRIFT in each frame, channel 2 further by its own shift against
// the reference (CH2). Every other slice is canvas B, broad and dim, moved by
// OTHER. The one-channel stack is channel 1 alone
var W = 192, H = 192, M = 24, Z = 5, T = 5, NC = 2;
var AT = [3, 3, 4, 2, 5];
var DRIFT = [[0, 0], [3, -2], [5, 1], [-2, 4], [6, -3]];
var CH2 = [[2, -1], [1, 1], [-2, 2], [3, 0], [0, -3]];
var OTHER = [[0, 0], [-7, 5], [8, 8], [-9, -4], [4, 9]];
var cvA = canvas(W, H, M, 150, 2, 5, 300, 1200);
var cvB = canvas(W, H, M, 60, 9, 14, 100, 300);
var planes = [];
for (var c0 = 0; c0 < NC; c0++) {
	var byZ = [];
	for (var z0 = 1; z0 <= Z; z0++) {
		var byT = [];
		for (var t0 = 0; t0 < T; t0++) {
			if (z0 == AT[t0]) {
				var dx = DRIFT[t0][0] + (c0 == 1 ? CH2[t0][0] : 0), dy = DRIFT[t0][1] + (c0 == 1 ? CH2[t0][1] : 0);
				byT.push(frame(cvA, W, H, M, dx, dy));
			} else {
				byT.push(frame(cvB, W, H, M, OTHER[t0][0], OTHER[t0][1]));
			}
		}
		byZ.push(byT);
	}
	planes.push(byZ);
}

var fileZT = tmp + "zt check series.tif", fileZT1 = tmp + "zt check one channel.tif", fileP = tmp + "zt check plane.tif", fileP1 = tmp + "zt check one plane.tif";
var saidFile = tmp + "zt check said.txt", details = tmp + "zt check details/", driftCsv = details + "Frame drift.csv";
hyperFile(fileZT, W, H, planes);
hyperFile(fileZT1, W, H, [planes[0]]);
var gone = [saidFile, fileP, fileP1, driftCsv];
for (var g = 0; g < gone.length; g++) new java.io.File(gone[g])["delete"]();
new java.io.File(details).mkdirs();

// The program, all but its first calls, and the drive after it. Single
// image's StackRecordOne, which Many images has no copy of, run beside it
var prog = read(dir + "Align many images.ijm");
var cut0 = prog.indexOf("\nCaRoot = ProgramRoot();\n"), endCall = "\nManyMain();\n", cut1 = prog.indexOf(endCall);
if (cut0 < 0 || cut1 < cut0) throw "Align many images.ijm's first calls are not where this check looks for them";
var body = prog.substring(0, cut0 + 1) + prog.substring(cut1 + endCall.length);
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
	throw "Align single image.ijm defines no function " + name;
}
var recordOne = fn(read(dir + "Align single image.ijm"), "StackRecordOne");
function q(p) { return "\"" + p.replace(/\\/g, "/") + "\""; }
function dumpDrift(name, n) {
	return "ztS = \"\"; for (ztI = 0; ztI < " + n + "; ztI++) ztS = ztS + d2s(DriftX[ztI], 0) + \",\" + d2s(DriftY[ztI], 0) + \",\" + d2s(DriftHow[ztI], 0) + \",\" + d2s(DriftFrom[ztI], 0) + \";\"; ZtSay(\"" + name + "\", ztS);";
}
function dumpChan(name, n) {
	return "ztS = \"\"; for (ztI = 0; ztI < " + n + "; ztI++) ztS = ztS + d2s(ChanX[ztI], 0) + \",\" + d2s(ChanY[ztI], 0) + \",\" + d2s(ChanHow[ztI], 0) + \",\" + d2s(ChanFrom[ztI], 0) + \";\"; ZtSay(\"" + name + "\", ztS);";
}
// Each frame's slice picked for the series in hand, the image's range, the channels scored: "3,3,4,2,5,|2,5|,1,2,"
function dumpPicks(name, idx) {
	return "ztS = \"\"; for (ztI = 0; ztI < FrameSliceAt.length; ztI++) ztS = ztS + d2s(FrameSliceAt[ztI], 0) + \",\"; ZtSay(\"" + name + "\", ztS + \"|\" + d2s(RecSliceLo[" + idx + "], 0) + \",\" + d2s(RecSliceHi[" + idx + "], 0) + \"|\" + FrameSliceSet);";
}
function lines(name, call) {
	return "ZtSay(\"" + name + "\", replace(" + call + ", \"\\n\", \"|\"));";
}
function dims(name) {
	return "getDimensions(ztW, ztH, ztC, ztZ, ztT); ZtSay(\"" + name + "\", d2s(ztC, 0) + \",\" + d2s(ztZ, 0) + \",\" + d2s(ztT, 0) + \",\" + getTitle() + \",\" + d2s(nImages, 0) + \",\" + isOpen(\"_TSeries\"));";
}
// The memory constants and the search range, for the needs worked by hand
var R = 30;
var NEED = {};
var needNames = ["NEED_OPEN", "NEED_OPEN_PLANES", "NEED_WRITE", "NEED_WRITE_F32", "NEED_READ_PLANES", "NEED_MEASURE", "NEED_MEASURE_MB", "NEED_PAIR_F32", "NEED_CORR", "NEED_SERIES_CORR", "NEED_SERIES_MB", "NEED_REGIONS"];
for (var n0 = 0; n0 < needNames.length; n0++) NEED[needNames[n0]] = parseFloat(constantValue(prog, needNames[n0]));
// G1's region in this Java, read apart from the programs: 0 under another collector, -1 if it does not read
function jvmRegion() {
	try {
		var c = Packages.java.lang.Class.forName("com.sun.management.HotSpotDiagnosticMXBean");
		var b = Packages.java.lang.management.ManagementFactory.getPlatformMXBean(c);
		if (String(b.getVMOption("UseG1GC").getValue()) != "true") return 0;
		return Number(String(b.getVMOption("G1HeapRegionSize").getValue()));
	} catch (e) { return -1; }
}
var REGION = jvmRegion();
// Each case: the pixel bytes, width, height, slices, frames, measured, of 16-bit planes. The 1024 x 1024
// planes (2 MiB) are over half a region under 4 MiB, so G1 holds each in whole regions
var NEEDS = [[320000, 200, 200, 2, 2, 1], [320000, 200, 200, 1, 2, 1], [3200000, 200, 200, 4, 5, 1], [3200000, 200, 200, 4, 5, 0], [80000, 200, 200, 1, 1, 1],
	[12582912, 1024, 1024, 3, 1, 1], [16777216, 1024, 1024, 1, 4, 1], [16777216, 1024, 1024, 1, 4, 0]];
var needDrive = ["ZtSay(\"region\", d2s(HeapRegionBytes(), 0));"];
for (var n1 = 0; n1 < NEEDS.length; n1++) {
	var nd = NEEDS[n1], ndPlane = nd[1] * nd[2] * 2;
	// Every other case leaves the plane's bytes unread, so the plane is the bytes over the planes counted
	needDrive.push("ShapeC = " + (nd[0] / (ndPlane * nd[3] * nd[4])) + "; ShapeZ = " + nd[3] + "; ShapeT = " + nd[4] + "; ShapePlaneBytes = " + (n1 % 2 === 0 ? ndPlane : -1)
		+ "; ZtSay(\"need " + n1 + "\", d2s(ImageNeedBytes(" + nd[0] + ", " + nd[1] + ", " + nd[2] + ", " + nd[5] + "), 3));");
}
function heapArray(bytes, r) {
	var s = bytes + 16;
	if (r <= 0 || s <= r / 2) return s;
	return r * Math.ceil(s / r);
}
function fastSize(n) {
	for (var m = Math.max(Math.round(n), 1); ; m++) {
		var x = m;
		while (x % 2 === 0) x = x / 2;
		while (x % 3 === 0) x = x / 3;
		while (x % 5 === 0) x = x / 5;
		if (x === 1) return m;
	}
}
function needByHand(b, w, h, z, t, m, r) {
	var planeBytes = w * h * 2;
	var plane = heapArray(planeBytes, r);
	var image = plane * b / planeBytes;
	var f32 = heapArray(w * h * 4, r);
	var slice = image / Math.max(1, z * t);
	var room = NEED.NEED_REGIONS * r;
	// A z stack, a time series or both is read a plane at a time: one frame's channels at one slice, and the reader's planes
	var read = 0;
	if (z > 1 || t > 1) {
		image = slice;
		read = NEED.NEED_READ_PLANES * plane;
	}
	var out = NEED.NEED_OPEN * image + NEED.NEED_OPEN_PLANES * plane + read;
	var wr = NEED.NEED_WRITE * image + NEED.NEED_WRITE_F32 * f32 + read;
	if (wr > out) out = wr;
	var cols = fastSize(w + R), rows = fastSize(h + R);
	var corr = 2 * heapArray(rows * cols * 8, r) + heapArray(rows * cols * 4, r);
	var pair = NEED.NEED_PAIR_F32 * f32 + NEED.NEED_CORR * corr + read;
	if (t > 1) {
		// A series' frames matched one after another
		pair = pair + NEED.NEED_SERIES_CORR * corr + NEED.NEED_SERIES_MB * 1048576;
		var drift = image + pair;
		if (drift > out) out = drift;
	}
	if (m != 1) return out + room;
	var meas = NEED.NEED_MEASURE * slice + pair;
	// Measuring what is cut from an image read a plane at a time holds a fixed amount more
	if (z > 1 || t > 1) meas = meas + NEED.NEED_MEASURE_MB * 1048576;
	if (meas > out) out = meas;
	return out + room;
}

var drive = [
	"var ZtSaid = \"\";",
	"setBatchMode(true);",
	"CaRoot = " + q(dir) + ";",
	// The kinds
	"KindWanted = -1;",
	"ZtSay(\"any 4 5\", KindRefusal(4, 5));",
	"KindWanted = 3; StackSlices = 34; SeriesFrames = 12;",
	"ZtSay(\"zt 20 50\", KindRefusal(20, 50));",
	"ZtSay(\"zt 1 12\", KindRefusal(1, 12));",
	"ZtSay(\"zt 34 1\", KindRefusal(34, 1));",
	"ZtSay(\"zt 1 1\", KindRefusal(1, 1));",
	"KindWanted = 2; SeriesFrames = 120;",
	"ZtSay(\"t 34 12\", KindRefusal(34, 12));",
	"KindWanted = 1;",
	"ZtSay(\"z 34 12\", KindRefusal(34, 12));",
	"KindWanted = 0;",
	"ZtSay(\"flat 34 12\", KindRefusal(34, 12));",
	// The words
	"ZStepUm = 0.2; FrameIntervalS = 30; FrameStepWords = \"30 s\";",
	"ZtSay(\"words both\", StackSeriesWords(34, 12, \"um\"));",
	"ZStepUm = 0;",
	"ZtSay(\"words no step\", StackSeriesWords(34, 12, \"um\"));",
	"ZStepUm = 0.2; FrameIntervalS = 0; FrameStepWords = \"\";",
	"ZtSay(\"words no interval\", StackSeriesWords(34, 12, \"um\"));",
	"ZStepUm = 0;",
	"ZtSay(\"words neither\", StackSeriesWords(34, 12, \"um\"));",
	"ZStepUm = 0.5; FrameIntervalS = 2.5; FrameStepWords = \"2.5 s\";",
	"KindLine = StackSeriesWords(4, 5, \"um\");",
	"FrameIntervalS = 120; FrameStepWords = \"2 min\";",
	"ZtSay(\"words min\", StackSeriesWords(5, 3, \"um\"));",
	"FrameIntervalS = 2.5; FrameStepWords = \"2.5 s\";",
	"ImageWords = \"the image\";",
	"ZtSay(\"sentence\", KindSentence());",
	"StackRun = 1; ZtSay(\"noun zt\", SeriesNoun());",
	"StackRun = 0; ZtSay(\"noun t\", SeriesNoun());",
	// One channel: the plane cut is frame 1's own sharpest slice
	"ChannelsDetected = 1;",
	"PathCount = 1;",
	"AllocateRecommendations();",
	"AllocateSeries();",
	"AllocateSlices();",
	"ChannelNames = newArray(1); ChannelNames[0] = \"DAPI\";",
	"ChannelUsed = newArray(1); ChannelUsed[0] = 1;",
	"BrightfieldChannels = \",\";",
	"ReferenceChannel = 1;",
	"CorrectedChannel = newArray(1);",
	"StackRun = 1; SeriesRun = 1; StackSlices = " + Z + "; SeriesFrames = " + T + "; KindWanted = 3;",
	"KeepSeries = 1;",
	"open(" + q(fileZT1) + "); rename(\"Original Image\"); SetChannelPositions(); Stack.setPosition(1, 5, 4);",
	"SlicePlane(0);",
	"FramePlane(0);",
	dims("one cut plane"),
	"ZtSay(\"one cut pick\", d2s(RecSliceAt[0], 0) + \",\" + RecSliceSet[0]);",
	"saveAs(\"Tiff\", " + q(fileP1) + ");",
	"selectImage(\"_TSeries\");",
	dims("one cut kept"),
	"close(\"*\");",
	// The made image's run: Per-image offset, channel 2 onto channel 1, two images
	"ChannelsDetected = 2;",
	"PathCount = 2;",
	"AllocateRecommendations();",
	"AllocateSeries();",
	"AllocateSlices();",
	"ChannelNames = newArray(\"DAPI\", \"GFP\");",
	"ChannelUsed = newArray(1, 1);",
	"BrightfieldChannels = \",\";",
	"RecTileSize[0] = 32; RecTileSize[1] = 32;",
	"OffsetSearchRange = " + R + ";",
	"ShiftCandidateMargin = 2;",
	"ReferenceChannel = 1;",
	"CorrectedChannel = newArray(0, 1);",
	"ChannelMode = newArray(\"\", \"bright\");",
	"RecGate[0] = \"\"; RecGate[1] = \"\";",
	"RecReason[1] = \"Recommended\";",
	"RecScore[0] = 40;",
	"OffsetKind = \"random\";",
	"Sampling = \"whole\";",
	"DriftKept = 0;",
	// The plane cut, as OpenIndex makes it: the series kept whole beside frame 1's sharpest slice
	"KeepSeries = 1;",
	"open(" + q(fileZT) + "); rename(\"Original Image\"); SetChannelPositions(); Stack.setPosition(2, 4, 5);",
	"SlicePlane(0);",
	"FramePlane(0);",
	dims("cut plane"),
	"ZtSay(\"cut pick\", d2s(RecSliceAt[0], 0) + \",\" + d2s(RecSlices[0], 0) + \",\" + RecSliceSet[0]);",
	"saveAs(\"Tiff\", " + q(fileP) + ");",
	"selectImage(\"_TSeries\");",
	dims("cut kept"),
	"close(\"*\");",
	// Not kept (Many images' pass A, Calculate offset): the plane alone
	"KeepSeries = 0;",
	"open(" + q(fileZT) + "); rename(\"Original Image\"); SetChannelPositions();",
	"SlicePlane(0);",
	"FramePlane(0);",
	dims("cut alone"),
	"close(\"*\");",
	// Frame 1's 2D answer for channel 2, on its sharpest slice, as AssessImage measures it
	"open(" + q(fileZT) + "); rename(\"Aligned\"); SetChannelPositions();",
	"selectImage(\"Aligned\"); Stack.setPosition(1, " + AT[0] + ", 1); run(\"Select None\"); run(\"Duplicate...\", \"title=_z1ref\");",
	"selectImage(\"Aligned\"); Stack.setPosition(2, " + AT[0] + ", 1); run(\"Select None\"); run(\"Duplicate...\", \"title=_z1c2\");",
	"MeasureOffset(\"_z1ref\", \"_z1c2\"); RecBx[1] = offsetX; RecBy[1] = offsetY; RecBsx[1] = offsetSubX; RecBsy[1] = offsetSubY; RecBm[1] = offsetMargin; RecBe[1] = offsetAtEdge;",
	"close(\"_z1ref\"); close(\"_z1c2\");",
	// The matches on the whole image, as pass B and Apply offset make them, frame 1 picked afresh
	"RecSliceAt[0] = 0;",
	"ZtSay(\"W why\", DriftSeries(0, \"Aligned\", \"Channel alignment\"));",
	dumpPicks("W picks drift", 0),
	"ztS = \"\"; for (ztI = 0; ztI < SliceScores.length; ztI++) ztS = ztS + d2s(SliceScores[ztI], 3) + \",\"; ZtSay(\"W scores\", ztS);",
	"ZtSay(\"W sharpest\", d2s(RecSharpest[0], 0) + \",\" + d2s(RecSharpest[1], 0));",
	"SeriesChannels(0, \"Aligned\", \"Channel alignment\", 1);",
	dumpPicks("W picks", 0),
	dumpDrift("W drift", T),
	dumpChan("W chan", NC * T),
	// Frame drift.csv: the slice each frame was measured on, its last column
	"DriftRow[0] = DriftPack();",
	"MoveX = newArray(4); MoveY = newArray(4); LeftX = newArray(4); LeftY = newArray(4); LeftKnown = newArray(4);",
	"SeriesMoves(0);",
	"DetailsDir = " + q(details) + ";",
	"WriteFrameDrift(\"zt.tif\", 0, 0);",
	// Kept for the series in hand: asked again over the same channels, nothing picked again
	"FrameSliceAt[1] = 9;",
	"SeriesSlices(0, \"Aligned\");",
	"ZtSay(\"kept again\", d2s(FrameSliceAt[1], 0));",
	// Another image: picked again, frame 1 first
	"SeriesSlices(1, \"Aligned\");",
	dumpPicks("other image picks", 1),
	// Other channels: picked again, over them
	"CorrectedChannel = newArray(1, 0);",
	"SeriesSlices(1, \"Aligned\");",
	dumpPicks("other channels picks", 1),
	"CorrectedChannel = newArray(0, 1);",
	// A series of one slice: slice 1 in every frame, nothing picked
	"selectImage(\"Aligned\"); run(\"Select None\"); run(\"Duplicate...\", \"title=_t1 duplicate slices=3\");",
	"SeriesSlices(1, \"_t1\");",
	dumpPicks("one slice picks", 1),
	"close(\"_t1\");",
	// Frame 1's slice held in every frame instead: the frames whose content moved along z are not found
	"SeriesSlices(0, \"Aligned\");",
	"for (ztI = 0; ztI < " + T + "; ztI++) FrameSliceAt[ztI] = " + AT[0] + ";",
	"SeriesAllocate(" + T + ");",
	"ztOk = DriftChannel(0, \"Aligned\", " + T + ", 32, \"Channel alignment\");",
	dumpDrift("held drift", T),
	// Keep drift: no drift, each frame's channels still matched on its own slice
	"FrameSliceKey = \"\";",
	"DriftKept = 1;",
	"ZtSay(\"K why\", DriftSeries(0, \"Aligned\", \"Channel alignment\"));",
	"ZtSay(\"K key\", FrameSliceKey);",
	"SeriesChannels(0, \"Aligned\", \"Channel alignment\", 1);",
	dumpPicks("K picks", 0),
	dumpChan("K chan", NC * T),
	"DriftKept = 0;",
	"close(\"*\");",
	// The matches on the series kept beside frame 1, as Per-image offset makes them, every frame picked afresh
	"KeepSeries = 1;",
	"open(" + q(fileZT) + "); rename(\"Original Image\"); SetChannelPositions();",
	"SlicePlane(0);",
	"FramePlane(0);",
	"KeepSeries = 0;",
	"FrameSliceKey = \"\";",
	"ZtSay(\"C why\", DriftSeries(0, \"_TSeries\", \"Channel alignment\"));",
	"SeriesChannels(0, \"_TSeries\", \"Channel alignment\", 1);",
	dumpPicks("C picks", 0),
	dumpDrift("C drift", T),
	dumpChan("C chan", NC * T),
	"close(\"*\");",
	"CloseLogWindow();"
].concat(needDrive).concat([
	// The records in a run of z stacks over time, frame 1 on slice 3 of 5 and the frames on 2 to 5
	"ZStepUm = 0.5; FrameIntervalS = 2.5; FrameStepWords = \"2.5 s\";",
	"StackRun = 1; SeriesRun = 1; StackSlices = " + Z + "; SeriesFrames = " + T + ";",
	"RecUsable[0] = 1; RecUsable[1] = 0;",
	"RecSliceAt[0] = " + AT[0] + "; RecSlices[0] = " + Z + "; RecSliceSet[0] = \",1,2,\";",
	"RecSharpest[0] = " + AT[0] + "; RecSharpest[1] = 2;",
	"RecSliceLo[0] = 2; RecSliceHi[0] = 5;",
	"OffsetKind = \"random\"; DriftKept = 0; OneChannelSeries = 0;",
	"ZtSay(\"sharpest words\", SharpestWords(0));",
	lines("record random", "StackRecordMany()"),
	lines("one record random", "StackRecordOne()"),
	lines("series record random", "SeriesRecordMany()"),
	lines("how random", "SeriesHowWords()"),
	"ZtSay(\"result line\", SliceMeasuredWords(0));",
	"DriftKept = 1;",
	lines("record random kept", "StackRecordMany()"),
	lines("one record random kept", "StackRecordOne()"),
	"DriftKept = 0;",
	"OffsetKind = \"calculate\";",
	lines("record calculate", "StackRecordMany()"),
	lines("one record calculate", "StackRecordOne()"),
	"OffsetKind = \"apply\";",
	lines("record apply", "StackRecordMany()"),
	lines("one record apply", "StackRecordOne()"),
	"DriftKept = 1;",
	lines("record apply kept", "StackRecordMany()"),
	lines("one record apply kept", "StackRecordOne()"),
	"DriftKept = 0; OffsetKind = \"random\";",
	"RecSliceSet[0] = \",1,\";",
	lines("one record one channel", "StackRecordOne()"),
	"RecSliceSet[0] = \",1,2,\";",
	"RecSliceLo[0] = 3; RecSliceHi[0] = 3;",
	lines("record same", "StackRecordMany()"),
	"ZtSay(\"result line same\", SliceMeasuredWords(0));",
	"RecSliceLo[0] = 0; RecSliceHi[0] = 0;",
	lines("record frame 1", "StackRecordMany()"),
	lines("one record frame 1", "StackRecordOne()"),
	"ZtSay(\"result line frame 1\", SliceMeasuredWords(0));",
	"DriftKept = 0; StackRun = 0; SeriesRun = 1; OffsetKind = \"random\";",
	lines("series record t", "SeriesRecordMany()"),
	"StackRun = 1; SeriesRun = 0;",
	lines("record z", "StackRecordMany()"),
	"ZtSay(\"result line z\", SliceMeasuredWords(0));",
	"File.saveString(ZtSaid, " + q(saidFile) + ");"
]);
var say = "function ZtSay(zySaid, zyValue) {\n\tZtSaid = ZtSaid + zySaid + \"=\" + zyValue + \"\\n\";\n}\n";
var interp = new Packages.ij.macro.Interpreter();
interp.setIgnoreErrors(true);
// A macro that stops (exit) throws: caught, so the check still reports and the JVM ends
try {
	interp.run(body + "\n" + drive.join("\n") + "\n" + say + recordOne + "\n");
} catch (e) {
	no("the macro stopped: " + e);
}
var err = interp.getErrorMessage();
if (err != null && ("" + err) != "") no("the macro stopped: " + err);
var S = {};
if (new java.io.File(saidFile).isFile()) {
	var said = read(saidFile).split("\n");
	for (var L = 0; L < said.length; L++) {
		var k = said[L].indexOf("=");
		if (k > 0) S[said[L].substring(0, k)] = said[L].substring(k + 1);
	}
} else {
	no("the macro wrote nothing");
}

// The kinds
same("any kind: a z stack over time taken", S["any 4 5"], "");
same("a run of z stacks over time takes another depth and length", S["zt 20 50"], "");
same("a run of z stacks over time skips a time series", S["zt 1 12"], "Has no z slices, the representative image has 34 in each frame");
same("a run of z stacks over time skips a z stack", S["zt 34 1"], "Has one frame, the representative image has 12");
same("a run of z stacks over time skips a flat image", S["zt 1 1"], "Has one frame, the representative image has 12");
same("a run of time series skips a z stack over time", S["t 34 12"], "Has 34 z slices, the representative image is a time series");
same("a run of z stacks skips a z stack over time", S["z 34 12"], "Has 12 frames, the representative image has one");
same("a run of flat images skips a z stack over time", S["flat 34 12"], "Has 12 frames, the representative image has one");
// The words
same("the read-back line", S["words both"], "z stack over time, 34 slices 0.2 um apart in each of 12 frames 30 s apart");
same("the read-back line, no step", S["words no step"], "z stack over time, 34 slices in each of 12 frames 30 s apart, the slice spacing not stated");
same("the read-back line, no interval", S["words no interval"], "z stack over time, 34 slices 0.2 um apart in each of 12 frames, the frame interval not stated");
same("the read-back line, neither", S["words neither"], "z stack over time, 34 slices in each of 12 frames, their spacing and interval not stated");
same("the read-back line in the file's own unit", S["words min"], "z stack over time, 5 slices 0.5 um apart in each of 3 frames 2 min apart");
same("the sentence", S["sentence"], "The image is a z stack over time, 4 slices 0.5 um apart in each of 5 frames 2.5 s apart");
same("the noun, a z stack over time", S["noun zt"], "z stack over time");
same("the noun, a time series", S["noun t"], "time series");
same("the result screen's line", S["result line"], "Measured in each frame on its sharpest slice: slice 3 of 5 in frame 1, slices 2 to 5 over the series");
same("the result screen's line, every frame on one slice", S["result line same"], "Measured in each frame on its sharpest slice: slice 3 of 5 in frame 1, the same slice in every frame");
same("the result screen's line, frame 1 alone measured", S["result line frame 1"], "Measured on slice 3 of 5 in frame 1, the sharpest");
same("the result screen's line for a z stack, as it always is", S["result line z"], "Measured on slice 3 of 5, the sharpest");

// The plane cut
same("one channel: frame 1 cut on its sharpest slice, the series kept whole beside it", S["one cut plane"], "1,1,1,Original Image,2,1");
same("one channel: the slice picked on frame 1", S["one cut pick"], AT[0] + ",,1,");
same("one channel: the series kept whole", (S["one cut kept"] || "").split(",").slice(0, 3).join(","), "1," + Z + "," + T);
var d1 = pixelsDiffer(fileP1, [planes[0]], AT[0] - 1, [0]);
if (d1 === 0) ok("one channel: frame 1's plane is its sharpest slice, pixel for pixel"); else no(d1 < 0 ? "one channel: frame 1's plane was not saved as cut (" + d1 + ")" : "one channel: frame 1's plane differs from its sharpest slice in " + d1 + " places");
same("the plane cut: frame 1's sharpest slice, every channel, the series kept whole beside it", S["cut plane"], "2,1,1,Original Image,2,1");
same("the plane cut: the slice picked on frame 1, over channels 1 and 2", S["cut pick"], AT[0] + "," + Z + ",,1,2,");
same("the series kept whole, every slice and frame", (S["cut kept"] || "").split(",").slice(0, 3).join(","), NC + "," + Z + "," + T);
same("the plane cut not kept: frame 1's plane alone", S["cut alone"], "2,1,1,Original Image,1,0");
var dP = pixelsDiffer(fileP, planes, AT[0] - 1, [0]);
if (dP === 0) ok("frame 1's plane is its sharpest slice, pixel for pixel"); else no(dP < 0 ? "frame 1's plane was not saved as cut (" + dP + ")" : "frame 1's plane differs from its sharpest slice in " + dP + " places");

// Each frame's pick: the content's slice in every frame, though it moves along z
var picks = AT.join(",") + ",|2,5|,1,2,";
same("each frame picked on its own sharpest slice by the drift's matches, following the content along z", S["W picks drift"], picks);
same("each frame's pick kept through its channels' matches", S["W picks"], picks);
var sc = (S["W scores"] || "").split(",");
var top = [0, 0];
for (var c1 = 0; c1 < NC; c1++) {
	var best = -1;
	for (var z1 = 0; z1 < Z; z1++) {
		var v1 = parseFloat(sc[c1 * Z + z1]);
		if (v1 > best) { best = v1; top[c1] = z1 + 1; }
	}
}
same("frame 1's scores kept, its sharpest slice the sharpest in each channel", top.join(","), AT[0] + "," + AT[0]);
same("each channel's sharpest slice, frame 1's", S["W sharpest"], AT[0] + "," + AT[0]);
same("asked again over the same channels, nothing picked again", S["kept again"], "9");
same("another image: picked again, frame 1 first", S["other image picks"], AT[0] + ",0,0,0,0,|" + AT[0] + "," + AT[0] + "|,1,2,");
same("other channels: picked again, over them", S["other channels picks"], AT[0] + ",0,0,0,0,|" + AT[0] + "," + AT[0] + "|,1,");
same("a series of one slice: slice 1 in every frame, no range", S["one slice picks"], "1,1,1,1,1,|0,0|,1,2,");

// The matches: the correction is the move undone, every frame clear and its own
function rows(text) {
	var out = [], parts = (text || "").split(";");
	for (var i = 0; i < parts.length; i++) {
		if (parts[i] === "") continue;
		var v = parts[i].split(",");
		out.push({ x: parseInt(v[0], 10), y: parseInt(v[1], 10), how: parseInt(v[2], 10), from: parseInt(v[3], 10) });
	}
	return out;
}
function checkDrift(what, got) {
	if (got.length != T) { no(what + ": " + got.length + " frames stored, not " + T); return; }
	var off = 0;
	for (var i = 0; i < T; i++) {
		var a = got[i];
		if (a.x != -DRIFT[i][0] || a.y != -DRIFT[i][1] || a.how != 1 || a.from != i + 1) { off++; print("    drift frame " + (i + 1) + ": " + a.x + "," + a.y + " how " + a.how + " from " + a.from + ", not " + (-DRIFT[i][0]) + "," + (-DRIFT[i][1])); }
	}
	if (off === 0) ok(what); else no(what + ": " + off + " of " + T + " frames not found to the pixel (above)");
}
function checkChan(what, got) {
	if (got.length != NC * T) { no(what + ": " + got.length + " slots stored, not " + NC * T); return; }
	var off = 0, other = 0;
	for (var i = 0; i < NC * T; i++) {
		var a = got[i], c = Math.floor(i / T), t = i % T;
		if (c === 0) { if (a.how != 2) other++; continue; }
		if (a.x != -CH2[t][0] || a.y != -CH2[t][1] || a.how != 1 || a.from != t + 1) { off++; print("    channel 2 frame " + (t + 1) + ": " + a.x + "," + a.y + " how " + a.how + " from " + a.from + ", not " + (-CH2[t][0]) + "," + (-CH2[t][1])); }
	}
	if (off === 0) ok(what); else no(what + ": " + off + " frames not found to the pixel (above)");
	if (other === 0) ok(what + ", the reference unmeasured"); else no(what + ": the reference's slots measured");
}
same("the whole image: no refusal", S["W why"], "");
checkDrift("the whole image: the drift, each frame's own slice matched to frame 1's", rows(S["W drift"]));
checkChan("the whole image: channel 2 matched to the reference channel in each frame, on that frame's own slice", rows(S["W chan"]));
same("the series kept beside frame 1: no refusal", S["C why"], "");
same("the series kept beside frame 1: each frame picked as on the whole image", S["C picks"], picks);
checkDrift("the series kept beside frame 1: the drift", rows(S["C drift"]));
checkChan("the series kept beside frame 1: each frame's channels", rows(S["C chan"]));
same("the drift is the same matched by Per-image offset's path as by pass B's", S["C drift"], S["W drift"]);
same("each frame's channels are the same matched by Per-image offset's path as by pass B's", S["C chan"], S["W chan"]);
same("Keep drift: no refusal", S["K why"], "");
same("Keep drift: nothing picked for the drift", S["K key"], "");
same("Keep drift: each frame picked by its channels' matches", S["K picks"], picks);
checkChan("Keep drift: each frame's channels on its own slice", rows(S["K chan"]));
var held = rows(S["held drift"]), heldOff = 0, heldMoved = 0;
for (var t2 = 1; t2 < held.length; t2++) {
	var found = held[t2].x == -DRIFT[t2][0] && held[t2].y == -DRIFT[t2][1];
	if (AT[t2] == AT[0] && !found) heldOff++;
	if (AT[t2] != AT[0] && !found) heldMoved++;
}
var moved = 0;
for (var t3 = 1; t3 < T; t3++) if (AT[t3] != AT[0]) moved++;
if (held.length == T && heldOff === 0 && heldMoved == moved) ok("frame 1's slice held in every frame: the " + moved + " frames whose content moved along z not found, the other found, so the picks are what finds them");
else no("frame 1's slice held in every frame: " + heldMoved + " of the " + moved + " frames whose content moved along z not found, " + heldOff + " other frames not found");

// Frame drift.csv: the slice measured, its last column
function csvSplit(line) {
	var out = [], cur = "", inQ = false;
	for (var i = 0; i < line.length; i++) {
		var ch = line.charAt(i);
		if (inQ) {
			if (ch == "\"") { if (line.charAt(i + 1) == "\"") { cur += "\""; i++; } else inQ = false; }
			else cur += ch;
		} else if (ch == "\"") inQ = true;
		else if (ch == ",") { out.push(cur); cur = ""; }
		else cur += ch;
	}
	out.push(cur);
	return out;
}
if (!new java.io.File(driftCsv).isFile()) no("Frame drift.csv was not written");
else {
	var dl = read(driftCsv).replace(/\r/g, "").replace(/\n+$/, "").split("\n");
	var head = dl[0].split(",");
	same("Frame drift.csv: the slice measured, its last column", head[head.length - 1], "Slice_Measured");
	same("Frame drift.csv: a row per channel and frame", "" + (dl.length - 1), "" + (NC * T));
	var nBad = 0;
	for (var r5 = 1; r5 < dl.length; r5++) {
		var f5 = csvSplit(dl[r5]), t5 = parseInt(f5[3], 10) - 1;
		if (f5.length != head.length || f5[f5.length - 1] != "" + AT[t5] || Math.abs(parseFloat(f5[4]) + DRIFT[t5][0]) > 0.75 || Math.abs(parseFloat(f5[5]) + DRIFT[t5][1]) > 0.75) { nBad++; if (nBad < 4) print("    row " + (r5 + 1) + ": " + dl[r5]); }
	}
	if (nBad === 0) ok("Frame drift.csv: each frame's row names the slice it was measured on, its drift beside it");
	else no("Frame drift.csv: " + nBad + " rows do not name their frame's slice (above)");
}

// The memory
var regionRead = parseFloat(S["region"]);
if (REGION > 0 && regionRead === REGION) ok("the region the programs read, " + REGION + " bytes, is G1's in this Java");
else if (REGION === 0 && regionRead === 0) ok("not G1 in this Java, and the programs round nothing");
else no("the programs read a region of " + S["region"] + " bytes, this Java's is " + REGION);
for (var n2 = 0; n2 < NEEDS.length; n2++) {
	var nd2 = NEEDS[n2], want = needByHand(nd2[0], nd2[1], nd2[2], nd2[3], nd2[4], nd2[5], Math.max(REGION, 0));
	var got2 = parseFloat(S["need " + n2]);
	if (Math.abs(got2 - want) < 0.01) ok("the memory need, " + nd2[1] + " x " + nd2[2] + " planes, " + nd2[3] + " slices and " + nd2[4] + " frames, measured " + nd2[5]);
	else no("the memory need, " + nd2[1] + " x " + nd2[2] + " planes, " + nd2[3] + " slices and " + nd2[4] + " frames, measured " + nd2[5] + ": " + got2 + ", not " + want);
}

// The records
var RULE = constantValue(prog, "SLICE_RULE_WORDS").replace(/^"|"$/g, "");
var SHIFTS = constantValue(prog, "SHIFTS_FILE").replace(/^"|"$/g, "");
var FRAMES = constantValue(prog, "FRAME_DRIFT_FILE").replace(/^"|"$/g, "");
var kindZT = "Kind: z stacks over time (the representative image: 5 slices 0.5 um apart in each of 5 frames 2.5 s apart)|";
var together = "the channels marked to align and the reference are sharpest together";
var apartLine = "  Series where a channel's own sharpest slice is not the slice measured: 1 of 1, by up to 1 slice|";
var eachLine = "  Each series' slices and the slice measured are in " + SHIFTS + "|";
var whereLine = "  Each series' slices and the slice measured in its frame 1 are in " + SHIFTS + ", the slice measured in each frame in " + FRAMES + "|";
var movedLine = "  Series measured on other slices than their frame 1's: 1 of 1, by up to 2 slices|";
var zLine = "  Drift along z is not corrected|";
var lateral = "  Every slice of a frame moved by that frame's moves, along x and y only|";
same("the record, Per-image offset", S["record random"], kindZT
	+ "  Each series measured in each frame on the slice where " + together + "|"
	+ "  " + RULE + "|" + apartLine + movedLine + zLine + whereLine + lateral);
same("the record, Per-image offset with Keep drift: no line on drift along z", S["record random kept"], kindZT
	+ "  Each series measured in each frame on the slice where " + together + "|"
	+ "  " + RULE + "|" + apartLine + movedLine + whereLine + lateral);
same("the record, Calculate offset: frame 1's slice, nothing moved", S["record calculate"], kindZT
	+ "  Each series measured on one slice of its frame 1, where " + together + "|"
	+ "  " + RULE + "|" + apartLine + eachLine);
same("the record, Apply offset: the drift's slices", S["record apply"], kindZT
	+ "  Each series' drift measured in each frame on the slice where " + together + "|"
	+ "  " + RULE + "|" + apartLine + movedLine + zLine + whereLine + lateral);
same("the record, Apply offset with Keep drift: no slice measured", S["record apply kept"], kindZT + lateral);
same("the record, every frame on frame 1's slice", S["record same"], kindZT
	+ "  Each series measured in each frame on the slice where " + together + "|"
	+ "  " + RULE + "|" + apartLine + "  Series measured on other slices than their frame 1's: 0 of 1|" + zLine + whereLine + lateral);
same("the record, no frame but frame 1 measured: no count of series", S["record frame 1"], kindZT
	+ "  Each series measured in each frame on the slice where " + together + "|"
	+ "  " + RULE + "|" + apartLine + whereLine + lateral);
same("the record's series lines leave the Kind line to the slices'", S["series record random"],
	"  Each series measured on its frame 1, which decides the kind of match and the outlier review|" + S["how random"]
	+ "  Each series' frame count is in " + SHIFTS + ", and each frame's shifts in " + FRAMES + "|");
same("the record of a run of time series keeps its Kind line", (S["series record t"] || "").split("|")[0], "Kind: time series (the representative image: 5 frames 2.5 s apart)");
same("the record of a run of z stacks, as it always is", S["record z"], "Kind: z stacks (the representative image: z stack, 5 slices 0.5 um apart)|"
	+ "  Each stack measured on one slice, where " + together + "|"
	+ "  " + RULE + "|"
	+ "  Stacks where a channel's own sharpest slice is not the slice measured: 1 of 1, by up to 1 slice|"
	+ "  Each stack's slices and the slice measured are in " + SHIFTS + "|"
	+ "  Every slice moved by its channel's shift, along x and y only|");
// Single image's record of the same series
var kindOne = "Kind: z stack over time, 5 slices 0.5 um apart in each of 5 frames 2.5 s apart|";
var sharpLine = "  Each channel's sharpest slice in frame 1: " + S["sharpest words"] + "|";
same("each channel's sharpest slice in frame 1, in words", S["sharpest words"], "Channel 1 (DAPI) 3, Channel 2 (GFP) 2");
same("Single image's record, Per-image offset: frame 1's slice and the range", S["one record random"], kindOne
	+ "  Measured in each frame on the slice where channels 1 and 2 are sharpest together: slice 3 of 5 in frame 1, slices 2 to 5 over the series|"
	+ "  " + RULE + "|" + sharpLine + zLine + lateral);
same("Single image's record, Keep drift: no line on drift along z", S["one record random kept"], kindOne
	+ "  Measured in each frame on the slice where channels 1 and 2 are sharpest together: slice 3 of 5 in frame 1, slices 2 to 5 over the series|"
	+ "  " + RULE + "|" + sharpLine + lateral);
same("Single image's record, Calculate offset: frame 1's slice alone", S["one record calculate"], kindOne
	+ "  Measured on slice 3 of 5 of frame 1, where channels 1 and 2 are sharpest together|"
	+ "  " + RULE + "|" + sharpLine);
same("Single image's record, Apply offset: the drift's slices", S["one record apply"], kindOne
	+ "  The drift measured in each frame on the slice where channels 1 and 2 are sharpest together: slice 3 of 5 in frame 1, slices 2 to 5 over the series|"
	+ "  " + RULE + "|" + sharpLine + zLine + lateral);
same("Single image's record, Apply offset with Keep drift: no slice measured", S["one record apply kept"], kindOne + lateral);
same("Single image's record, one channel", S["one record one channel"], kindOne
	+ "  Measured in each frame on the slice where channel 1 is sharpest: slice 3 of 5 in frame 1, slices 2 to 5 over the series|"
	+ "  " + RULE + "|" + sharpLine + zLine + lateral);
same("Single image's record, no frame but frame 1 measured", S["one record frame 1"], kindOne
	+ "  Measured on slice 3 of 5 of frame 1, where channels 1 and 2 are sharpest together|"
	+ "  " + RULE + "|" + sharpLine + lateral);

var made = [fileZT, fileZT1, fileP, fileP1, saidFile, driftCsv];
for (var m = 0; m < made.length; m++) new java.io.File(made[m])["delete"]();
new java.io.File(details)["delete"]();
if (failures.length === 0) print("PASS " + passed + " checks: z stacks over time taken, the other kinds skipped, the words, the plane cut, each frame picked on its own sharpest slice as the content moves along z, the drift and each frame's channels to the pixel on those picks, the same by both paths and with Keep drift, Frame drift.csv's slice column, the memory and both records as written");
else print("FAIL " + failures.length + " of " + (passed + failures.length) + " checks (above)");
java.lang.System.exit(0);
