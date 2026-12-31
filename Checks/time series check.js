// Copyright (C) 2026 University of Rochester
// Licensed under the GNU General Public License v3.0 or later; see LICENSE.txt.
//
// TIME SERIES, verify.sh's series check. Runs
// Align many images.ijm whole but for its first calls (check_between holds
// Align single image.ijm's shared functions to the same text) through ImageJ's
// macro interpreter in this JVM, and drives its functions:
//   the refusals: a time series is taken, in a run of series an image of
//     another kind is skipped (a z stack over time among them), and a series
//     is skipped in a run of another kind
//   the words: the read-back line, with and without an interval, and the
//     interval read in seconds from minutes, milliseconds and seconds
//   the frame cut: "Original Image" becomes frame 1, every channel, wherever
//     the series stood, the series kept beside it only when asked. A
//     one-channel series becomes its frame 1, a flat image is left as it is
//   the corrections: the harness's answers into OffsetKind, DriftOnly and
//     DriftKept (ScriptedCorrections), a one-channel series its
//     drift alone, and Calculate offset never asked
//   the matches on a series made here, four channels over six frames, the
//     whole field moved by whole pixels known here and each channel moved
//     against the reference by a whole shift known here, different in each
//     frame: the drift is the reference channel's frames matched to its
//     frame 1, to the pixel, and each frame's channels are matched to the
//     reference channel of that frame, to the pixel, by the kind chosen
//     (bright on channel 2, gaps on channel 3, an inverted copy). A frame of
//     noise alone, in one channel and in the reference, is not clear and
//     takes the nearest clear frame's answer, the earlier on a tie. A channel
//     with no kind, or not aligned at review, is not matched. Keep drift
//     measures no drift and still matches the channels. A reference with too
//     little structure is refused in words
//   the clear rule and the fill by hand: at the search edge, two likely
//     shifts, the structure gate; frame 1 not clear takes another frame's
//     answer, and with no clear frame frame 1's answer stands
//   the matches kept as text and read back the same, text that does not read
//     refused
//   the moves: Align to integer is the drift's sub-pixel shift rounded plus
//     the channel's whole answer in that frame, Align to decimal the two
//     sub-pixel parts added to the thousandth, Deterministic offset the
//     drift's whole pixels plus the stored offset, Keep drift no drift. Frame
//     1's move is the shift the channel is recorded as moved by. The series'
//     crop is the largest move each way, its whole pixels plus 2 when a move
//     is part of a pixel. Too small for its moves is refused in words
//   the files and words: Frame drift.csv's rows, its header once, the slice
//     measured empty in a series without z slices, the shifts' Frames
//     column only in a run of series, the drift's largest step,
//     the result screen's lines and the record's lines
//   the warn when more than half the frames after frame 1 took another
//     frame's answer, for the drift or a channel, exactly half not warned,
//     none clear said so, and the plot's from the matches as kept. The tally
//     of the series written: the drift's line, each channel's whole move
//     over the frames and its frames taken, the series warned and named
//   the result screen's crop, the window's own (Alignment choice.js)
//     worked from each channel's moves (SeriesExtent), equal to the crop the
//     series is cropped by, in Align to integer and to decimal, and its
//     words. Keep drift's line on the planes. Channel sampling.csv's channels
//     taken from every frame's moves. An OME-TIFF's aligned name without
//     ".ome", but where another file would take that name
//   a frame took another frame's answer only when its answer came from
//     another frame, frame 1 keeping its own not counted. Many images count
//     the series whose drift is not corrected apart from those that took
//     another frame's answer on most frames, before the record's list. The
//     drift's largest step beside a frame that took another's is the step as
//     corrected, and the summary's largest total and step say so
// The correlation is the compiled one in the helpers jar, loaded as the
// programs load it (CorrelationLoad).
// Run: java -cp <nashorn-core>;<asm jars>;<ij jar>;<helpers jar>;<groovy jar>;<jtransforms jar>
//   org.openjdk.nashorn.tools.Shell "time series check.js" -- <Plugin folder/> <scratch folder/>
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

// A seeded generator (Park and Miller), so the made images are the same each run
var seed = 20261205;
function rand() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
function gauss() {
	var u = Math.max(rand(), 1e-12), v = rand();
	return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
function clamp(v) { return Math.max(0, Math.min(65535, Math.round(v))); }

// A canvas of n bright blobs on 400, m px wider than a w x h frame on each side
function canvas(w, h, m, n) {
	var cw = w + 2 * m, ch = h + 2 * m, a = [];
	for (var i = 0; i < cw * ch; i++) a.push(400);
	for (var k = 0; k < n; k++) {
		var bx = rand() * cw, by = rand() * ch, s = 2 + 4 * rand(), amp = 300 + 900 * rand(), r = Math.ceil(3 * s);
		for (var y = Math.max(0, Math.floor(by - r)); y <= Math.min(ch - 1, Math.ceil(by + r)); y++) {
			for (var x = Math.max(0, Math.floor(bx - r)); x <= Math.min(cw - 1, Math.ceil(bx + r)); x++) {
				a[y * cw + x] += amp * Math.exp(-((x - bx) * (x - bx) + (y - by) * (y - by)) / (2 * s * s));
			}
		}
	}
	return { w: cw, a: a };
}
// A frame of the canvas, its content moved dx right and dy down, noise added. Inverted: dark blobs on 2400
function frame(cv, w, h, m, dx, dy, inverted) {
	var px = [];
	for (var y = 0; y < h; y++) {
		for (var x = 0; x < w; x++) {
			var v = cv.a[(y + m - dy) * cv.w + (x + m - dx)];
			if (inverted) v = 2400 - v;
			px.push(clamp(v + 15 * gauss()));
		}
	}
	return px;
}
// A frame of noise alone
function noise(w, h) {
	var px = [];
	for (var i = 0; i < w * h; i++) px.push(clamp(400 + 15 * gauss()));
	return px;
}

// A 16-bit ImageJ TIFF series, planes[c][t] each w * h values, its frame interval when given
function seriesFile(path, w, h, planes, interval, unit) {
	var nc = planes.length, nt = planes[0].length;
	var st = new Packages.ij.ImageStack(w, h);
	for (var t = 0; t < nt; t++) {
		for (var c = 0; c < nc; c++) {
			var a = planes[c][t], sp = Packages.java.lang.reflect.Array.newInstance(java.lang.Short.TYPE, w * h);
			for (var i = 0; i < a.length; i++) sp[i] = (a[i] > 32767) ? a[i] - 65536 : a[i];
			st.addSlice("", new Packages.ij.process.ShortProcessor(w, h, sp, null));
		}
	}
	var imp = new Packages.ij.ImagePlus("made", st);
	imp.setDimensions(nc, 1, nt);
	imp.setOpenAsHyperStack(true);
	if (nc > 1) imp = new Packages.ij.CompositeImage(imp, Packages.ij.CompositeImage.COMPOSITE);
	if (interval) {
		var cal = imp.getCalibration();
		cal.frameInterval = interval;
		cal.setTimeUnit(unit);
		imp.setCalibration(cal);
	}
	new Packages.ij.io.FileSaver(imp).saveAsTiff(path);
}
function pixelsDiffer(path, planes, t) {
	var imp = Packages.ij.IJ.openImage(path);
	if (imp == null) return -1;
	var diff = 0, w = imp.getWidth();
	for (var c = 0; c < planes.length; c++) {
		var ip = imp.getStack().getProcessor(c + 1), src = planes[c][t];
		for (var i = 0; i < src.length; i++) if (ip.get(i % w, Math.floor(i / w)) != src[i]) diff++;
	}
	imp.close();
	return diff;
}

// The made series: four channels over six frames, 192 x 192. The whole field's
// content moved by DRIFT (dx right, dy down) in each frame. Channel 2's content
// moved further by its own shift against the reference in each frame (CH2),
// channel 3, an inverted copy matched by its gaps, by its own (CH3). Channel
// 1's frame 4 and channel 2's frame 5 are noise alone, and channel 4 is noise
// alone throughout
var W = 192, H = 192, M = 16, T = 6, NC = 4;
var DRIFT = [[0, 0], [3, -2], [5, 1], [2, 2], [-4, 6], [7, -3]];
var CH2 = [[1, -1], [2, 0], [-1, 3], [3, 3], [0, 0], [0, -2]];
var CH3 = [[-2, 1], [-2, 1], [-3, 2], [-2, 1], [-2, 1], [-2, 1]];
var NOISE = [[3], [4], [], [0, 1, 2, 3, 4, 5]];
function isNoise(c, t) { return NOISE[c].indexOf(t) >= 0; }
var cvA = canvas(W, H, M, 150);
var planes = [[], [], [], []];
for (var t0 = 0; t0 < T; t0++) {
	var d0 = DRIFT[t0];
	planes[0].push(isNoise(0, t0) ? noise(W, H) : frame(cvA, W, H, M, d0[0], d0[1], false));
	planes[1].push(isNoise(1, t0) ? noise(W, H) : frame(cvA, W, H, M, d0[0] + CH2[t0][0], d0[1] + CH2[t0][1], false));
	planes[2].push(frame(cvA, W, H, M, d0[0] + CH3[t0][0], d0[1] + CH3[t0][1], true));
	planes[3].push(noise(W, H));
}
var one = [[]];
for (var t1 = 0; t1 < 4; t1++) one[0].push(noise(32, 24));
var tiny = [[noise(8, 8), noise(8, 8), noise(8, 8)]];

var fileS = tmp + "t check series.tif", fileOne = tmp + "t check one.tif", fileFlat = tmp + "t check flat.tif";
// The series with channel 2 left out and the gap closed, as FluoroMAP converts it
var fileG = tmp + "t check gap.tif";
var fileMin = tmp + "t check min.tif", fileMs = tmp + "t check ms.tif", fileSec = tmp + "t check sec.tif", fileNone = tmp + "t check none.tif";
var fileOdd = tmp + "t check odd.tif";
var fileP1 = tmp + "t check plane.tif", fileP2 = tmp + "t check one plane.tif", saidFile = tmp + "t check said.txt";
var details = tmp + "t check details/", drift = details + "Frame drift.csv";
var detailsK = tmp + "t check details kept/", driftK = detailsK + "Frame drift.csv";
var detailsD = tmp + "t check details stored/", driftD = detailsD + "Frame drift.csv";
var omeDir = tmp + "t check ome/";
seriesFile(fileS, W, H, planes);
seriesFile(fileG, W, H, [planes[0], planes[2], planes[3]]);
seriesFile(fileOne, 32, 24, one);
seriesFile(fileFlat, 32, 24, [[one[0][0]]]);
seriesFile(fileMin, 8, 8, tiny, 0.5, "min");
seriesFile(fileMs, 8, 8, tiny, 250, "ms");
seriesFile(fileSec, 8, 8, tiny, 2, "sec");
seriesFile(fileNone, 8, 8, tiny);
seriesFile(fileOdd, 8, 8, tiny, 3, "yr");
new java.io.File(details).mkdirs();
new java.io.File(detailsK).mkdirs();
new java.io.File(detailsD).mkdirs();
var gone = [saidFile, fileP1, fileP2, drift, driftK, driftD];
for (var g = 0; g < gone.length; g++) new java.io.File(gone[g])["delete"]();

// The program, all but its first calls, and the drive after it
var prog = read(dir + "Align many images.ijm");
var cut0 = prog.indexOf("\nCaRoot = ProgramRoot();\n"), endCall = "\nManyMain();\n", cut1 = prog.indexOf(endCall);
if (cut0 < 0 || cut1 < cut0) throw "Align many images.ijm's first calls are not where this check looks for them";
var body = prog.substring(0, cut0 + 1) + prog.substring(cut1 + endCall.length);
function q(p) { return "\"" + p.replace(/\\/g, "/") + "\""; }
function dumpDrift(name, n) {
	return "tsS = \"\"; for (tsI = 0; tsI < " + n + "; tsI++) tsS = tsS + d2s(DriftX[tsI], 0) + \",\" + d2s(DriftY[tsI], 0) + \",\" + d2s(DriftSubX[tsI], 6) + \",\" + d2s(DriftSubY[tsI], 6) + \",\" + d2s(DriftHow[tsI], 0) + \",\" + d2s(DriftFrom[tsI], 0) + \";\"; TsSay(\"" + name + "\", tsS);";
}
function dumpChan(name, n) {
	return "tsS = \"\"; for (tsI = 0; tsI < " + n + "; tsI++) tsS = tsS + d2s(ChanX[tsI], 0) + \",\" + d2s(ChanY[tsI], 0) + \",\" + d2s(ChanSubX[tsI], 6) + \",\" + d2s(ChanSubY[tsI], 6) + \",\" + d2s(ChanHow[tsI], 0) + \",\" + d2s(ChanFrom[tsI], 0) + \",\" + d2s(ChanMargin[tsI], 6) + \";\"; TsSay(\"" + name + "\", tsS);";
}
function dumpRoles(name) {
	return "tsS = \"\"; for (tsI = 0; tsI < ChannelsDetected; tsI++) tsS = tsS + d2s(ChanRole[tsI], 0) + \",\"; TsSay(\"" + name + "\", tsS);";
}
function dumpMoves(name, idx, n) {
	return "SeriesMoves(" + idx + "); tsS = \"\"; for (tsI = 0; tsI < " + n + "; tsI++) tsS = tsS + d2s(SeriesMoveX[tsI], 6) + \",\" + d2s(SeriesMoveY[tsI], 6) + \";\"; TsSay(\"" + name + "\", tsS);"
		+ " TsSay(\"" + name + " crop\", d2s(RecCropL[" + idx + "], 0) + \",\" + d2s(RecCropR[" + idx + "], 0) + \",\" + d2s(RecCropT[" + idx + "], 0) + \",\" + d2s(RecCropB[" + idx + "], 0));";
}
function dumpRecorded(name, slot) {
	return "TsSay(\"" + name + "\", d2s(MoveX[" + slot + "], 6) + \",\" + d2s(MoveY[" + slot + "], 6) + \",\" + d2s(LeftX[" + slot + "], 6) + \",\" + d2s(LeftY[" + slot + "], 6) + \",\" + d2s(LeftKnown[" + slot + "], 0));";
}
// Frame 1's 2D answers, as AssessImage measures them: channel 2 by its maximum, channel 3 by its minimum
function cut(title, c, t) {
	return "selectImage(\"_TSeries\"); Stack.setPosition(" + c + ", 1, " + t + "); run(\"Select None\"); run(\"Duplicate...\", \"title=" + title + "\");";
}
var bad = {
	channels: "2|0|0,1|0,0,0,0,1,1;0,0,0,0,1,2|0,0,0,0,0,2,1;0,0,0,0,0,2,2;0,0,0,0,0,2,1;0,0,0,0,0,2,2",
	frames: "3|0|0,1,1,2|0,0,0,0,1,1;0,0,0,0,1,2|" + new Array(13).join("0,0,0,0,0,2,1;").replace(/;$/, ""),
	number: "2|0|0,1,1,2|0,0,0,0,1,1;0,0,a,0,1,2|" + new Array(9).join("0,0,0,0,0,2,1;").replace(/;$/, ""),
	kept: "2|k|0,1,1,2|0,0,0,0,1,1;0,0,0,0,1,2|" + new Array(9).join("0,0,0,0,0,2,1;").replace(/;$/, "")
};
// The corrections' flags, as the drift pair's lines say them
var corr = "tsA = tsA + OffsetKind + \",\" + d2s(DriftOnly, 0) + \",\" + d2s(DriftKept, 0) + \";\";";
var drive = [
	"var TsSaid = \"\";",
	"setBatchMode(true);",
	"CaRoot = " + q(dir) + ";",
	// The refusals
	"KindWanted = -1;",
	"TsSay(\"any 1 12\", KindRefusal(1, 12));",
	"KindWanted = 2;",
	"SeriesFrames = 120;",
	"TsSay(\"t 1 50\", KindRefusal(1, 50));",
	"TsSay(\"t 34 1\", KindRefusal(34, 1));",
	"TsSay(\"t 1 1\", KindRefusal(1, 1));",
	"TsSay(\"t 34 12\", KindRefusal(34, 12));",
	"KindWanted = 0;",
	"TsSay(\"flat 1 12\", KindRefusal(1, 12));",
	"KindWanted = 1;",
	"StackSlices = 34;",
	"TsSay(\"z 1 12\", KindRefusal(1, 12));",
	// The words
	"FrameIntervalS = 3.68; FrameStepWords = \"3.68 s\";",
	"TsSay(\"words 120\", SeriesWords(120));",
	"FrameIntervalS = 600; FrameStepWords = \"10 min\";",
	"TsSay(\"words min\", SeriesWords(3));",
	"FrameIntervalS = 0; FrameStepWords = \"\";",
	"TsSay(\"words none\", SeriesWords(120));",
	"FrameIntervalS = 60; FrameStepWords = \"60 s\";",
	"KindLine = SeriesWords(5);",
	"ImageWords = \"the representative image\";",
	"TsSay(\"sentence\", KindSentence());",
	"open(" + q(fileMin) + "); TsSay(\"interval min\", d2s(FrameIntervalSeconds(), 6)); close(\"*\");",
	"open(" + q(fileMs) + "); TsSay(\"interval ms\", d2s(FrameIntervalSeconds(), 6)); close(\"*\");",
	"open(" + q(fileSec) + "); TsSay(\"interval sec\", d2s(FrameIntervalSeconds(), 6)); close(\"*\");",
	"open(" + q(fileNone) + "); TsSay(\"interval none\", d2s(FrameIntervalSeconds(), 6)); close(\"*\");",
	"open(" + q(fileMin) + "); TsSay(\"words of min\", FrameIntervalWords()); close(\"*\");",
	"open(" + q(fileMs) + "); TsSay(\"words of ms\", FrameIntervalWords()); close(\"*\");",
	"open(" + q(fileSec) + "); TsSay(\"words of sec\", FrameIntervalWords()); close(\"*\");",
	"open(" + q(fileNone) + "); TsSay(\"words of none\", FrameIntervalWords()); close(\"*\");",
	"open(" + q(fileOdd) + "); TsSay(\"words of odd\", FrameIntervalWords()); close(\"*\");",
	// An ImageJ TIFF's own interval put back after an open that read it as seconds, or lost it, as Bio-Formats does
	"open(" + q(fileMin) + "); Stack.setFrameInterval(0.5); Stack.setTUnit(\"sec\"); tsW = FrameIntervalWords(); KeepStatedInterval(" + q(fileMin) + "); TsSay(\"kept min\", tsW + \"|\" + FrameIntervalWords() + \"|\" + d2s(FrameIntervalSeconds(), 6)); close(\"*\");",
	"open(" + q(fileMin) + "); Stack.setFrameInterval(0); Stack.setTUnit(\"sec\"); tsW = FrameIntervalWords(); KeepStatedInterval(" + q(fileMin) + "); TsSay(\"kept lost\", tsW + \"|\" + FrameIntervalWords()); close(\"*\");",
	"open(" + q(fileNone) + "); KeepStatedInterval(" + q(fileNone) + "); TsSay(\"kept none\", FrameIntervalWords()); close(\"*\");",
	// The frame cut: kept, then not, then one channel, then a flat image
	"KeepSeries = 1;",
	"open(" + q(fileS) + "); Stack.setPosition(2, 1, 4);",
	"FramePlane(0);",
	"getDimensions(tsW, tsH, tsC, tsZ, tsT);",
	"TsSay(\"plane kept\", d2s(tsC, 0) + \",\" + d2s(tsZ, 0) + \",\" + d2s(tsT, 0) + \",\" + getTitle() + \",\" + d2s(nImages, 0) + \",\" + isOpen(\"_TSeries\"));",
	"saveAs(\"Tiff\", " + q(fileP1) + "); close(\"*\");",
	"KeepSeries = 0;",
	"open(" + q(fileS) + ");",
	"FramePlane(0);",
	"TsSay(\"plane alone\", getTitle() + \",\" + d2s(nImages, 0));",
	"close(\"*\");",
	"open(" + q(fileOne) + "); Stack.setFrame(3);",
	"FramePlane(0);",
	"getDimensions(tsW, tsH, tsC, tsZ, tsT);",
	"TsSay(\"one plane\", d2s(tsC, 0) + \",\" + d2s(tsZ, 0) + \",\" + d2s(tsT, 0) + \",\" + getTitle() + \",\" + d2s(nImages, 0));",
	"saveAs(\"Tiff\", " + q(fileP2) + "); close(\"*\");",
	"open(" + q(fileFlat) + "); tsTitle = getTitle();",
	"FramePlane(0);",
	"tsSame = 0; if (getTitle() == tsTitle) tsSame = 1;",
	"TsSay(\"flat left\", d2s(tsSame, 0) + \",\" + d2s(nImages, 0));",
	"close(\"*\");",
	// The corrections, scripted: offset= and drift= alone, then corrections=, then Calculate offset, never asked.
	// Each OffsetKind, DriftOnly and DriftKept
	"SeriesRun = 1; OneChannelSeries = 0; OffsetKind = \"random\"; Scripted = 1; ScOffset = \"random\"; ScCorrections = \"\"; tsA = \"\";",
	"ScDrift = \"keep\"; ScriptedCorrections(3, 12); " + corr,
	"ScDrift = \"\"; ScriptedCorrections(3, 12); " + corr,
	"ScDrift = \"correct\"; ScriptedCorrections(3, 12); " + corr,
	"ScDrift = \"keep\"; ScriptedCorrections(1, 12); " + corr,
	"ScDrift = \"keep\"; ScriptedCorrections(3, 1); " + corr,
	"ScDrift = \"keep\"; ScOffset = \"apply\"; ScriptedCorrections(3, 12); " + corr + " ScOffset = \"random\";",
	"ScDrift = \"\"; ScCorrections = \"drift\"; ScriptedCorrections(3, 12); " + corr,
	"ScCorrections = \"channels\"; ScOffset = \"apply\"; ScriptedCorrections(3, 12); " + corr + " ScOffset = \"random\";",
	"ScCorrections = \"both\"; ScriptedCorrections(3, 12); " + corr + " ScCorrections = \"\";",
	"OffsetKind = \"calculate\"; DriftOnly = 1; DriftKept = 1; AskCorrectionsOf(\"\", 0, \"x\"); " + corr,
	"TsSay(\"drift pair\", tsA);",
	"Scripted = 0; ScDrift = \"\"; ScOffset = \"\"; DriftKept = 0; DriftOnly = 0; OffsetKind = \"random\";",
	// The made series, Per-image offset: four channels, two images
	"ChannelsDetected = 4;",
	"PathCount = 2;",
	"AllocateRecommendations();",
	"AllocateSeries();",
	"AllocateSlices();",
	"ChannelNames = newArray(\"DAPI\", \"GFP\", \"RFP\", \"BF\");",
	"RecTileSize[0] = 32; RecTileSize[1] = 32;",
	"OffsetSearchRange = 30;",
	"ShiftCandidateMargin = 2;",
	"ReferenceChannel = 1;",
	"CorrectedChannel = newArray(0, 1, 1, 1);",
	"ChannelMode = newArray(\"\", \"bright\", \"gaps\", \"none\");",
	"RecGate[0] = \"\"; RecGate[1] = \"\"; RecGate[2] = \"\";",
	"RecReason[1] = \"Recommended\"; RecReason[2] = \"Aligned at review\";",
	"RecScore[0] = 40; RecScore[4] = 2;",
	"OffsetKind = \"random\";",
	"Sampling = \"whole\";",
	"TsSay(\"ref why\", SeriesReferenceWhy(0));",
	"TsSay(\"ref why fails\", SeriesReferenceWhy(1));",
	"open(" + q(fileS) + "); rename(\"_TSeries\");",
	// Each channel's plane, as OpenIndex sets it
	"SetChannelPositions();",
	cut("_t1ref", 1, 1), cut("_t1c2", 2, 1), cut("_t1c3", 3, 1),
	"MeasureOffset(\"_t1ref\", \"_t1c2\"); RecBx[1] = offsetX; RecBy[1] = offsetY; RecBsx[1] = offsetSubX; RecBsy[1] = offsetSubY; RecBm[1] = offsetMargin; RecBe[1] = offsetAtEdge;",
	"MeasureOffset(\"_t1ref\", \"_t1c3\"); RecGx[2] = gapX; RecGy[2] = gapY; RecGsx[2] = gapSubX; RecGsy[2] = gapSubY; RecGm[2] = gapMargin; RecGe[2] = gapAtEdge;",
	"close(\"_t1ref\"); close(\"_t1c2\"); close(\"_t1c3\");",
	"TsSay(\"A why\", DriftSeries(0, \"_TSeries\", \"Channel alignment\"));",
	dumpRoles("A roles drift"),
	"SeriesChannels(0, \"_TSeries\", \"Channel alignment\", 1);",
	dumpRoles("A roles"),
	"TsSay(\"A left open\", d2s(nImages, 0) + \",\" + isOpen(\"_df_ref\") + \",\" + isOpen(\"_df_mov\") + \",\" + isOpen(\"_fc_ref\") + \",\" + isOpen(\"_fc_mov\"));",
	dumpDrift("A drift", T),
	dumpChan("A chan", NC * T),
	"DriftRow[0] = DriftPack();",
	"RecFrames[0] = DriftT;",
	"TsSay(\"A pack\", DriftRow[0]);",
	"TsSay(\"A pack frames\", DriftPackFrames(DriftRow[0]));",
	"SeriesAllocate(2); DriftKept = 1;",
	"tsOk = DriftUnpack(DriftRow[0]);",
	"TsSay(\"A unpack\", d2s(tsOk, 0) + \"|\" + DriftPack());",
	"TsSay(\"bad pack channels\", DriftPackFrames(\"" + bad.channels + "\"));",
	"TsSay(\"bad pack frames\", DriftPackFrames(\"" + bad.frames + "\"));",
	"TsSay(\"bad pack text\", DriftPackFrames(\"x\"));",
	"TsSay(\"bad unpack\", DriftUnpack(\"" + bad.number + "\"));",
	"TsSay(\"bad unpack kept\", DriftUnpack(\"" + bad.kept + "\"));",
	"tsOk = DriftUnpack(DriftRow[0]);",
	"TsSay(\"A measured\", replace(SeriesMeasuredWords(0), \"\\n\", \"|\"));",
	"TsSay(\"A largest\", DriftLargestWords());",
	"tsL = DriftLargest(); TsSay(\"A largest numbers\", d2s(tsL[0], 6) + \",\" + d2s(tsL[1], 0) + \",\" + d2s(tsL[2], 6) + \",\" + d2s(tsL[3], 0));",
	// The moves: integer, then decimal, from the matches as kept
	"MoveX = newArray(8); MoveY = newArray(8); LeftX = newArray(8); LeftY = newArray(8); LeftKnown = newArray(8);",
	dumpMoves("moves integer", 0, NC * T),
	// The result screen's crop, from each plane's move as the image is moved, and the warn
	"TsSay(\"A extents\", \"\" + SeriesExtent(0, 0, 0) + \"|\" + SeriesExtent(0, 1, SeriesApplied(0, 1)) + \"|\" + SeriesExtent(0, 2, SeriesApplied(0, 2)) + \"|\" + SeriesExtent(0, 3, SeriesApplied(0, 3)));",
	"TsSay(\"A warn\", ShareWarnLines(0));",
	dumpRecorded("integer recorded 2", 1),
	dumpRecorded("integer recorded 3", 2),
	dumpRecorded("integer recorded 4", 3),
	"TsSay(\"A lines\", replace(SeriesLines(0, 1), \"\\n\", \"|\"));",
	"DetailsDir = " + q(details) + ";",
	"TallyReset();",
	"WriteFrameDrift(\"a.tif\", 0, 0);",
	"WriteFrameDrift(\"folder/b, c.tif\", 2, 0);",
	"TsSay(\"A tally\", \"\" + TallyDriftWords() + \"|\" + TallyRangeWords(0) + \"|\" + TallyRangeWords(1) + \"|\" + TallyRangeWords(2) + \"|\" + TallyRangeWords(3) + \"|\" + d2s(TallyChanFrames[1], 0) + \",\" + d2s(TallyChanTaken[1], 0) + \",\" + d2s(TallyChanFrames[2], 0) + \",\" + d2s(TallyChanTaken[2], 0) + \",\" + d2s(TallyChanFrames[3], 0) + \",\" + d2s(TallyWarnN, 0) + \",\" + d2s(TallySeries, 0));",
	"Sampling = \"subpixel\";",
	dumpMoves("moves decimal", 0, NC * T),
	"TsSay(\"A extents decimal\", \"\" + SeriesExtent(0, 0, 0) + \"|\" + SeriesExtent(0, 1, SeriesApplied(0, 1)) + \"|\" + SeriesExtent(0, 2, SeriesApplied(0, 2)) + \"|\" + SeriesExtent(0, 3, SeriesApplied(0, 3)));",
	dumpRecorded("decimal recorded 2", 1),
	"Sampling = \"whole\";",
	// What moves by its own match: the reference and a channel not aligned do not
	"TsSay(\"applied\", d2s(SeriesApplied(0, 0), 0) + \",\" + d2s(SeriesApplied(0, 1), 0) + \",\" + d2s(SeriesApplied(0, 2), 0) + \",\" + d2s(SeriesApplied(0, 3), 0));",
	"RecReason[2] = \"Not aligned at review\";",
	"TsSay(\"applied unshifted\", d2s(SeriesApplied(0, 2), 0));",
	"SeriesChannels(0, \"_TSeries\", \"x\", 1);",
	dumpRoles("roles known"),
	"SeriesChannels(0, \"_TSeries\", \"x\", 0);",
	dumpRoles("roles not known"),
	dumpChan("not known chan", NC * T),
	"RecReason[2] = \"Aligned at review\";",
	"ChannelMode[2] = \"none\";",
	"SeriesChannels(0, \"_TSeries\", \"x\", 1);",
	dumpRoles("roles no kind"),
	"ChannelMode[2] = \"gaps\";",
	"RecGate[1] = \"Too little structure\";",
	"SeriesChannels(0, \"_TSeries\", \"x\", 1);",
	dumpRoles("roles gated"),
	"RecGate[1] = \"\";",
	// Frame 1 not clear on the made series: its 2D answer with two likely shifts takes frame 2's
	"tsBm = RecBm[1]; RecBm[1] = 1.5;",
	"SeriesChannels(0, \"_TSeries\", \"x\", 1);",
	dumpChan("frame 1 two chan", NC * T),
	"DriftRow[0] = DriftPack();",
	"TsSay(\"frame 1 two measured\", replace(SeriesMeasuredWords(0), \"\\n\", \"|\"));",
	"RecBm[1] = tsBm;",
	// Keep drift: no drift measured, the channels still matched in every frame
	"DriftKept = 1;",
	"TsSay(\"K why\", DriftSeries(0, \"_TSeries\", \"x\"));",
	dumpDrift("K drift", T),
	"SeriesChannels(0, \"_TSeries\", \"x\", 1);",
	dumpRoles("K roles"),
	dumpChan("K chan", NC * T),
	"DriftRow[0] = DriftPack();",
	"TsSay(\"K pack kept\", substring(DriftRow[0], 0, 4));",
	dumpMoves("moves kept", 0, NC * T),
	"TsSay(\"K extents\", \"\" + SeriesExtent(0, 0, 0) + \"|\" + SeriesExtent(0, 1, SeriesApplied(0, 1)) + \"|\" + SeriesExtent(0, 2, SeriesApplied(0, 2)) + \"|\" + SeriesExtent(0, 3, SeriesApplied(0, 3)));",
	"TsSay(\"K measured\", replace(SeriesMeasuredWords(0), \"\\n\", \"|\"));",
	"TsSay(\"K lines\", replace(SeriesLines(0, 0), \"\\n\", \"|\"));",
	"TsSay(\"K edge\", d2s(DriftEdgeCount(), 0));",
	"DetailsDir = " + q(detailsK) + ";",
	"WriteFrameDrift(\"a.tif\", 0, 0);",
	"DriftKept = 0;",
	// Deterministic offset: the drift measured, every other channel by the stored offset
	"OffsetKind = \"apply\";",
	"TsSay(\"D why\", DriftSeries(0, \"_TSeries\", \"x\"));",
	dumpRoles("D roles"),
	dumpDrift("D drift", T),
	"DriftRow[0] = DriftPack();",
	"MoveX = newArray(0, 2, -1, 0, 0, 0, 0, 0); MoveY = newArray(0, 0, 3, 1, 0, 0, 0, 0);",
	dumpMoves("moves apply", 0, NC * T),
	"TsSay(\"D lines\", replace(SeriesLines(0, 0), \"\\n\", \"|\"));",
	"DetailsDir = " + q(detailsD) + ";",
	"WriteFrameDrift(\"a.tif\", 0, 0);",
	"Sampling = \"subpixel\";",
	"MoveX = newArray(0, 1.25, -0.5, 0, 0, 0, 0, 0); MoveY = newArray(0, 0.125, 2, -1, 0, 0, 0, 0);",
	dumpMoves("moves apply decimal", 0, NC * T),
	"Sampling = \"whole\";",
	"OffsetKind = \"random\";",
	// Drift correction alone: no channel aligned, the drift measured on the reference, and every
	// channel moved by it, channel 4 brightfield (BF) as the program reads its name
	"DriftOnly = 1; BrightfieldChannels = \",4,\"; tsCorr = Array.copy(CorrectedChannel); DriftChannels(); for (tsI = 0; tsI < ChannelsDetected; tsI++) CorrectedChannel[tsI] = 0;",
	"TsSay(\"O why\", DriftSeries(0, \"_TSeries\", \"x\"));",
	"SeriesChannels(0, \"_TSeries\", \"x\", 1);",
	dumpRoles("O roles"),
	dumpDrift("O drift", T),
	"DriftRow[0] = DriftPack();",
	"TsSay(\"O applied\", d2s(SeriesApplied(0, 0), 0) + \",\" + d2s(SeriesApplied(0, 1), 0) + \",\" + d2s(SeriesApplied(0, 2), 0) + \",\" + d2s(SeriesApplied(0, 3), 0) + \",\" + d2s(ChannelIsBrightfield(4), 0));",
	"MoveX = newArray(8); MoveY = newArray(8); LeftX = newArray(8); LeftY = newArray(8); LeftKnown = newArray(8);",
	dumpMoves("moves drift alone", 0, NC * T),
	"Sampling = \"subpixel\";",
	dumpMoves("moves drift alone decimal", 0, NC * T),
	"Sampling = \"whole\";",
	"DriftOnly = 0; BrightfieldChannels = \",\"; CorrectedChannel = tsCorr;",
	// A reference with too little structure on frame 1
	"ReferenceChannel = 4;",
	"TsSay(\"R why\", DriftSeries(0, \"_TSeries\", \"x\"));",
	"ReferenceChannel = 1;",
	"close(\"*\");",
	// The clear rule
	"TsSay(\"how\", d2s(MatchHow(1, 50), 0) + \",\" + d2s(MatchHow(0, 1.99), 0) + \",\" + d2s(MatchHow(0, 2), 0) + \",\" + d2s(MatchHow(0, 1000), 0) + \",\" + d2s(MatchHow(1, 1), 0));",
	// The fill by hand, the second of two channels over five frames: frame 1 two likely shifts, frame 3
	// between two clear frames, frame 5 at the edge. Then three frames, none clear
	"tsX = newArray(9, 9, 9, 9, 9, 0, 10, 20, 30, 40); tsY = newArray(9, 9, 9, 9, 9, 0, -10, -20, -30, -40);",
	"tsSx = newArray(9, 9, 9, 9, 9, 0.25, 10.25, 20.25, 30.25, 40.25); tsSy = newArray(9, 9, 9, 9, 9, 0.5, -9.5, -19.5, -29.5, -39.5);",
	"tsHow = newArray(1, 1, 1, 1, 1, MATCH_TWO, MATCH_CLEAR, MATCH_GATE, MATCH_CLEAR, MATCH_EDGE); tsFrom = newArray(1, 2, 3, 4, 5, 1, 2, 3, 4, 5);",
	"MatchFill(tsX, tsY, tsSx, tsSy, tsHow, tsFrom, 5, 5);",
	"tsS = \"\"; for (tsI = 0; tsI < 10; tsI++) tsS = tsS + d2s(tsX[tsI], 0) + \",\" + d2s(tsY[tsI], 0) + \",\" + d2s(tsSx[tsI], 2) + \",\" + d2s(tsSy[tsI], 2) + \",\" + d2s(tsFrom[tsI], 0) + \";\"; TsSay(\"fill\", tsS);",
	"tsX = newArray(5, 6, 7); tsY = newArray(-5, -6, -7); tsSx = newArray(5.1, 6.1, 7.1); tsSy = newArray(-5.1, -6.1, -7.1);",
	"tsHow = newArray(MATCH_TWO, MATCH_GATE, MATCH_EDGE); tsFrom = newArray(1, 2, 3);",
	"MatchFill(tsX, tsY, tsSx, tsSy, tsHow, tsFrom, 0, 3);",
	"tsS = \"\"; for (tsI = 0; tsI < 3; tsI++) tsS = tsS + d2s(tsX[tsI], 0) + \",\" + d2s(tsY[tsI], 0) + \",\" + d2s(tsSx[tsI], 2) + \",\" + d2s(tsSy[tsI], 2) + \",\" + d2s(tsFrom[tsI], 0) + \";\"; TsSay(\"fill none\", tsS);",
	// By hand, image 2: three channels over five frames. The drift's frame 3 too little structure and
	// frame 5 at the edge. Channel 2's frame 1 two likely shifts and its frame 4 too little structure,
	// channel 3 with no clear frame
	"ChannelsDetected = 3;",
	"ChannelNames = newArray(\"A\", \"\", \"C\");",
	"RecReason[4] = \"Recommended\"; RecReason[5] = \"Recommended\";",
	"RecFrames[1] = 5;",
	"DriftT = 5; DriftKept = 0;",
	"DriftX = newArray(0, 3, 99, 6, 99); DriftY = newArray(0, 4, 99, 8, 99); DriftSubX = newArray(0, 3, 99, 6, 99); DriftSubY = newArray(0, 4, 99, 8, 99);",
	"DriftHow = newArray(1, 1, MATCH_GATE, 1, MATCH_EDGE); DriftFrom = newArray(1, 2, 3, 4, 5);",
	"MatchFill(DriftX, DriftY, DriftSubX, DriftSubY, DriftHow, DriftFrom, 0, 5);",
	"ChanRole = newArray(ROLE_REFERENCE, ROLE_MATCHED, ROLE_MATCHED);",
	"ChanX = newArray(0, 0, 0, 0, 0, 7, 1, 2, 99, 3, 5, 6, 7, 8, 9); ChanY = newArray(15); ChanSubX = newArray(0, 0, 0, 0, 0, 7.2, 1.2, 2.2, 99, 3.2, 5.2, 6.2, 7.2, 8.2, 9.2); ChanSubY = newArray(15);",
	"ChanMargin = newArray(15); ChanHow = newArray(2, 2, 2, 2, 2, MATCH_TWO, 1, 1, MATCH_GATE, 1, MATCH_TWO, MATCH_TWO, MATCH_EDGE, MATCH_GATE, MATCH_TWO);",
	"ChanFrom = newArray(1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5);",
	"MatchFill(ChanX, ChanY, ChanSubX, ChanSubY, ChanHow, ChanFrom, 5, 5);",
	"MatchFill(ChanX, ChanY, ChanSubX, ChanSubY, ChanHow, ChanFrom, 10, 5);",
	dumpDrift("E drift", 5),
	dumpChan("E chan", 15),
	"DriftRow[1] = DriftPack();",
	"TsSay(\"E warn\", replace(ShareWarnLines(1), \"\\n\", \"|\"));",
	// Channel 2 at exactly half too, frame 5 not clear: 2 of 4 after frame 1, not warned. Then as it was
	"ChanHow[9] = MATCH_EDGE; TsSay(\"E warn half channel\", replace(ShareWarnLines(1), \"\\n\", \"|\")); ChanHow[9] = 1;",
	"TsSay(\"E lines\", replace(SeriesLines(1, 0), \"\\n\", \"|\"));",
	"TsSay(\"E measured\", replace(SeriesMeasuredWords(1), \"\\n\", \"|\"));",
	"tsW = DriftSourceWords(0, 1); TsSay(\"E drift source\", tsW + \"|\" + DriftSourceWords(1, 1) + \"|\" + DriftSourceWords(2, 1) + \"|\" + DriftSourceWords(4, 1) + \"|\" + DriftSourceWords(0, 0) + \"|\" + DriftSourceWords(2, 0));",
	"tsW = MatchSourceWords(0, 1, 0, 0); TsSay(\"E match source\", tsW + \"|\" + MatchSourceWords(1, 0, 1, 3) + \"|\" + MatchSourceWords(1, 1, 1, 3) + \"|\" + MatchSourceWords(1, 3, 1, 3) + \"|\" + MatchSourceWords(2, 1, 1, 0) + \"|\" + MatchSourceWords(1, 1, 0, 3));",
	"TsSay(\"E counts\", d2s(MatchClearCount(ChanHow, 5, 5), 0) + \",\" + d2s(MatchClearCount(ChanHow, 10, 5), 0) + \",\" + d2s(MatchClearCount(DriftHow, 1, 4), 0) + \",\" + d2s(DriftEdgeCount(), 0));",
	"TsSay(\"E list\", MatchTakenList(ChanHow, ChanFrom, 5, 5));",
	"TsSay(\"E list one\", MatchTakenList(DriftHow, DriftFrom, 0, 3));",
	"tsHow = newArray(25); tsFrom = newArray(25); TsSay(\"E list long\", MatchTakenList(tsHow, tsFrom, 0, 25));",
	// Channel 3 clear on no frame keeps frame 1's own answer in frame 1, so 4 of its 5 frames took another's
	"TsSay(\"E taken\", \"\" + d2s(MatchTakenCount(ChanHow, ChanFrom, 5, 5), 0) + \",\" + d2s(MatchTakenCount(ChanHow, ChanFrom, 10, 5), 0) + \",\" + d2s(MatchClearCount(ChanHow, 10, 5), 0) + \"|\" + MatchTakenList(ChanHow, ChanFrom, 10, 5));",
	// The drift with no clear frame: not corrected, and said so
	"DriftHow = newArray(1, MATCH_GATE, MATCH_EDGE, MATCH_TWO, MATCH_TWO); DriftFrom = newArray(1, 1, 1, 1, 1);",
	"DriftX = newArray(5); DriftY = newArray(5); DriftSubX = newArray(5); DriftSubY = newArray(5);",
	"DriftRow[1] = DriftPack();",
	"TsSay(\"N largest\", DriftLargestWords());",
	"TsSay(\"N lines\", replace(SeriesLines(1, 0), \"\\n\", \"|\"));",
	"TsSay(\"N warn\", replace(ShareWarnLines(1), \"\\n\", \"|\"));",
	// More than half after frame 1 took another frame's answer: the drift 3 of 4, channel 2 3 of 4,
	// channel 3 every later frame frame 1's. Then the plot's, from the matches as kept
	"DriftX = newArray(0, 3, 3, 3, 3); DriftY = newArray(0, 4, 4, 4, 4); DriftSubX = newArray(0, 3, 3, 3, 3); DriftSubY = newArray(0, 4, 4, 4, 4);",
	"DriftHow = newArray(1, 1, MATCH_GATE, MATCH_EDGE, MATCH_TWO); DriftFrom = newArray(1, 2, 2, 2, 2);",
	"ChanHow = newArray(2, 2, 2, 2, 2, 1, MATCH_TWO, MATCH_GATE, MATCH_EDGE, 1, 1, MATCH_TWO, MATCH_GATE, MATCH_EDGE, MATCH_TWO);",
	"ChanFrom = newArray(1, 2, 3, 4, 5, 1, 1, 1, 5, 5, 1, 1, 1, 1, 1);",
	"TsSay(\"H warn\", replace(ShareWarnLines(1), \"\\n\", \"|\"));",
	"DriftRow[0] = \"\"; DriftRow[1] = DriftPack(); PathCount = 2;",
	"TsSay(\"H plot\", replace(SeriesShareWarn(), \"\\n\", \"|\"));",
	"MoveX = newArray(8); MoveY = newArray(8); LeftX = newArray(8); LeftY = newArray(8); LeftKnown = newArray(8);",
	"TallyReset(); SeriesMoves(1); SeriesTally(1, \"h.tif\");",
	"TsSay(\"H tally\", \"\" + TallyDriftWords() + \"|\" + TallyRangeWords(0) + \"|\" + TallyRangeWords(1) + \"|\" + TallyRangeWords(2) + \"|\" + d2s(TallyChanFrames[1], 0) + \",\" + d2s(TallyChanTaken[1], 0) + \",\" + d2s(TallyChanFrames[2], 0) + \",\" + d2s(TallyChanTaken[2], 0) + \"|\" + d2s(TallyWarnN, 0) + \"|\" + TallyWarnNames + \"|\" + replace(TallyWarnWords, \"\\n\", \"/\"));",
	"DriftHow = newArray(1, MATCH_GATE, MATCH_EDGE, MATCH_TWO, MATCH_TWO); SeriesTally(1, \"n.tif\");",
	"TsSay(\"HN tally\", \"\" + TallyDriftWords() + \"|\" + d2s(TallyWarnN, 0) + \"|\" + TallyWarnNames);",
	// N.tif's drift is not corrected and its channel 2 took another frame's answer on 3 of 4: in both groups
	"TsSay(\"HN none\", \"\" + d2s(TallyDriftNone, 0) + \"|\" + TallyNoneNames + \"|\" + d2s(SeriesTookMost(1), 0));",
	"tsRW = RecWritten; RecWritten = newArray(2); TsSay(\"HN record\", replace(SeriesEachMany(), \"\\n\", \"|\")); RecWritten = tsRW;",
	"DriftKept = 1; TsSay(\"kept tally\", TallyDriftWords()); DriftKept = 0;",
	"TallyReset(); DriftHow = newArray(1, MATCH_GATE, MATCH_EDGE, MATCH_TWO, MATCH_TWO); SeriesTally(1, \"n.tif\");",
	"TsSay(\"N tally\", TallyDriftWords());",
	// A series whose drift is not corrected, its channels clear in every frame, took no answer
	"tsCH = Array.copy(ChanHow); tsCF = Array.copy(ChanFrom);",
	"TallyReset(); ChanHow = newArray(2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1); ChanFrom = newArray(1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5);",
	"DriftHow = newArray(1, MATCH_GATE, MATCH_EDGE, MATCH_TWO, MATCH_TWO); SeriesTally(1, \"g.tif\");",
	"TsSay(\"G tally\", \"\" + d2s(TallyWarnN, 0) + \"|\" + TallyWarnNames + \"|\" + d2s(TallyDriftNone, 0) + \"|\" + TallyNoneNames + \"|\" + d2s(SeriesTookMost(1), 0) + \"|\" + TallyDriftWords());",
	"tsRW = RecWritten; RecWritten = newArray(2); TsSay(\"G record\", replace(SeriesEachMany(), \"\\n\", \"|\")); RecWritten = tsRW;",
	"ChanHow = tsCH; ChanFrom = tsCF;",
	// The drift clear on every frame after frame 1, the summary's line as corrected, no frame taken
	"TallyReset(); DriftHow = newArray(1, 1, 1, 1, 1); SeriesTally(1, \"c.tif\"); TsSay(\"C tally\", TallyDriftWords());",
	// The drift's largest step, all clear, then beside a frame that took another frame's answer: the earlier, both, the later
	"tsDH = Array.copy(DriftHow); tsDF = Array.copy(DriftFrom); tsDX = Array.copy(DriftSubX); tsDY = Array.copy(DriftSubY);",
	"DriftSubY = newArray(5); DriftSubX = newArray(0, 1, 1, 9, 9); DriftHow = newArray(1, 1, 1, 1, 1); DriftFrom = newArray(1, 2, 3, 4, 5); tsL = DriftLargestWords();",
	"DriftHow = newArray(1, 1, MATCH_GATE, 1, 1); DriftFrom = newArray(1, 2, 2, 4, 5); tsL = tsL + \"|\" + DriftLargestWords();",
	"DriftHow = newArray(1, 1, MATCH_GATE, MATCH_EDGE, 1); DriftFrom = newArray(1, 2, 2, 5, 5); tsL = tsL + \"|\" + DriftLargestWords();",
	"DriftSubX = newArray(0, 0, 9, 9, 9); DriftHow = newArray(1, 1, MATCH_TWO, 1, 1); DriftFrom = newArray(1, 2, 4, 4, 5); tsL = tsL + \"|\" + DriftLargestWords(); TsSay(\"L step\", tsL);",
	"DriftHow = tsDH; DriftFrom = tsDF; DriftSubX = tsDX; DriftSubY = tsDY;",
	// Channel sampling.csv's channels in a series: from every frame's moves, the reference moved by the drift
	"DriftHow = newArray(1, 1, 1, 1, 1); SeriesMoves(1); MoveX = newArray(8); MoveY = newArray(8);",
	"tsMeta = ImageMetadataSource; ImageMetadataSource = \"\"; ImageMetadataWhy = \"none here\"; SamplingUnread = \"\"; SamplingImages = 0;",
	"SamplingVerdict(\"x.tif\", 0, \"x.tif\", 1); tsA = d2s(SamplingImages, 0);",
	"tsF = RecFrames[1]; RecFrames[1] = 0; SamplingVerdict(\"x.tif\", 0, \"x.tif\", 1); tsA = tsA + \",\" + d2s(SamplingImages, 0); RecFrames[1] = tsF;",
	"TsSay(\"sampling series\", tsA);",
	"ImageMetadataSource = tsMeta;",
	// The integer rule by hand, image 2: two channels over three frames. The drift's frame 2 whole
	// answer 1 though its sub-pixel shift rounds to 0, its frame 3 the other way. Channel 2's frame 1
	// whole answer 2 though its sub-pixel shift rounds to 1, and its frame 2 sub-pixel shift added to
	// the drift's crosses a half that neither crosses alone
	"ChannelsDetected = 2;",
	"ChannelNames = newArray(\"A\", \"B\");",
	"RecReason[3] = \"Recommended\";",
	"DriftT = 3; DriftKept = 0;",
	"DriftX = newArray(0, 1, 0); DriftY = newArray(0, 0, -1); DriftSubX = newArray(0, 0.45, 0.6); DriftSubY = newArray(0, 0.3, -0.7);",
	"DriftHow = newArray(1, 1, 1); DriftFrom = newArray(1, 2, 3);",
	"ChanRole = newArray(ROLE_REFERENCE, ROLE_MATCHED);",
	"ChanX = newArray(0, 0, 0, 2, 0, 2); ChanY = newArray(0, 0, 0, -1, 0, 3); ChanSubX = newArray(0, 0, 0, 1.45, 0.4, 2.3); ChanSubY = newArray(0, 0, 0, -1.2, 0.35, 2.6);",
	"ChanMargin = newArray(0, 0, 0, 50, 50, 50); ChanHow = newArray(2, 2, 2, 1, 1, 1); ChanFrom = newArray(1, 2, 3, 1, 2, 3);",
	"MoveX = newArray(8); MoveY = newArray(8); LeftX = newArray(8); LeftY = newArray(8); LeftKnown = newArray(8);",
	dumpMoves("rule integer", 1, 6),
	dumpRecorded("rule recorded", 3),
	"Sampling = \"subpixel\";",
	dumpMoves("rule decimal", 1, 6),
	dumpRecorded("rule decimal recorded", 3),
	"Sampling = \"whole\";",
	"DriftKept = 1;",
	dumpMoves("rule kept", 1, 6),
	"DriftKept = 0;",
	"OffsetKind = \"apply\"; ChanRole = newArray(ROLE_REFERENCE, ROLE_STORED);",
	"MoveX = newArray(8); MoveY = newArray(8); MoveX[3] = 3; MoveY[3] = -2;",
	dumpMoves("rule apply", 1, 6),
	"OffsetKind = \"random\";",
	// The record's how lines
	"OneChannelSeries = 1; TsSay(\"how one\", replace(SeriesHowWords(), \"\\n\", \"|\")); OneChannelSeries = 0;",
	"TsSay(\"how random\", replace(SeriesHowWords(), \"\\n\", \"|\"));",
	"OffsetKind = \"apply\"; DriftKept = 1; TsSay(\"how apply kept\", replace(SeriesHowWords(), \"\\n\", \"|\")); OffsetKind = \"random\"; DriftKept = 0;",
	"DriftKept = 1; TsSay(\"how random kept\", replace(SeriesHowWords(), \"\\n\", \"|\")); DriftKept = 0;",
	// An OME-TIFF's aligned name, in a folder made here
	"File.makeDirectory(" + q(omeDir) + ");",
	"tsN = newArray(\"a.ome.tif\", \"b.ome.tif\", \"b.tif\", \"c.ome.tiff\", \"d.tif\", \"e.ome.czi\", \"g.ome.tif\", \"G.nd2\", \"h.OME.TIF\");",
	"for (tsI = 0; tsI < tsN.length; tsI++) File.saveString(\"x\", " + q(omeDir) + " + tsN[tsI]);",
	"tsS = \"\"; for (tsI = 0; tsI < tsN.length; tsI++) tsS = tsS + OutputBase(tsN[tsI], " + q(omeDir) + ") + \"|\"; TsSay(\"ome names\", tsS);",
	"for (tsI = 0; tsI < tsN.length; tsI++) tsOk = File.delete(" + q(omeDir) + " + tsN[tsI]);",
	"tsOk = File.delete(" + q(omeDir) + ");",
	// Too small for its moves, and the Frames column
	"RecCropL[0] = 60; RecCropR[0] = 50; RecCropT[0] = 0; RecCropB[0] = 0;",
	"TsSay(\"small\", SeriesCropRefusal(0, 100, 80));",
	"TsSay(\"not small\", SeriesCropRefusal(0, 120, 80));",
	"SeriesRun = 0;",
	"TsSay(\"columns flat\", SeriesColumns(0));",
	"SeriesRun = 1;",
	"RecFrames[0] = 6; RecFrames[1] = 0;",
	"TsSay(\"columns series\", SeriesColumns(0));",
	"TsSay(\"columns none\", SeriesColumns(1));",
	// FluoroMAP's case. Channel 2 left out of the file, so channel 3 is plane 2 and channel 4
	// plane 3, the rest set as for image A: the drift and channel 3's answers are A's
	"close(\"*\");",
	"ChannelsDetected = 4;",
	"PathCount = 2;",
	"AllocateRecommendations();",
	"AllocateSeries();",
	"AllocateSlices();",
	"ChannelNames = newArray(\"DAPI\", \"GFP\", \"RFP\", \"BF\");",
	"RecTileSize[0] = 32; RecTileSize[1] = 32;",
	"OffsetSearchRange = 30;",
	"ShiftCandidateMargin = 2;",
	"ReferenceChannel = 1;",
	"CorrectedChannel = newArray(0, 1, 1, 1);",
	"ChannelMode = newArray(\"\", \"bright\", \"gaps\", \"none\");",
	"RecGate[0] = \"\"; RecGate[1] = \"\"; RecGate[2] = \"\";",
	"RecReason[1] = \"Recommended\"; RecReason[2] = \"Aligned at review\";",
	"RecScore[0] = 40; RecScore[4] = 2;",
	"OffsetKind = \"random\"; Sampling = \"whole\"; DriftOnly = 0; DriftKept = 0;",
	"open(" + q(fileG) + "); rename(\"_TSeries\");",
	"channelPosition = newArray(1, 0, 2, 3);",
	cut("_t1ref", 1, 1), cut("_t1c3", 2, 1),
	"MeasureOffset(\"_t1ref\", \"_t1c3\"); RecGx[2] = gapX; RecGy[2] = gapY; RecGsx[2] = gapSubX; RecGsy[2] = gapSubY; RecGm[2] = gapMargin; RecGe[2] = gapAtEdge;",
	"close(\"_t1ref\"); close(\"_t1c3\");",
	"TsSay(\"G why\", DriftSeries(0, \"_TSeries\", \"x\"));",
	"SeriesChannels(0, \"_TSeries\", \"x\", 1);",
	dumpRoles("G roles"),
	dumpDrift("G drift", T),
	dumpChan("G chan", NC * T),
	// The reference left out: nothing matched, every other channel left not aligned
	"channelPosition = newArray(0, 1, 2, 3);",
	"SeriesChannels(0, \"_TSeries\", \"x\", 1);",
	dumpRoles("R roles"),
	// A drift channel the image does not hold is never read
	"channelPosition = newArray(1, 0, 2, 3);",
	"TsSay(\"G drift gone\", DriftChannel(1, \"_TSeries\", " + T + ", 32, \"x\"));",
	"close(\"*\");",
	"File.saveString(TsSaid, " + q(saidFile) + ");"
];
var say = "function TsSay(tySaid, tyValue) {\n\tTsSaid = TsSaid + tySaid + \"=\" + tyValue + \"\\n\";\n}\n";
var interp = new Packages.ij.macro.Interpreter();
interp.setIgnoreErrors(true);
// A macro that stops (exit) throws: caught, so the check still reports and the JVM ends
try {
	interp.run(body + "\n" + drive.join("\n") + "\n" + say);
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

// The refusals
same("any kind: a series taken", S["any 1 12"], "");
same("a run of series takes another length", S["t 1 50"], "");
same("a run of series skips a z stack", S["t 34 1"], "Has 34 z slices, the representative image is a time series");
same("a run of series skips a flat image", S["t 1 1"], "Has one frame, the representative image has 120");
same("a run of series skips a z stack over time", S["t 34 12"], "Has 34 z slices, the representative image is a time series");
same("a run of flat images skips a series", S["flat 1 12"], "Has 12 frames, the representative image has one");
same("a run of z stacks skips a series", S["z 1 12"], "Has 12 frames, the representative image has one");
// The words
same("the read-back line", S["words 120"], "Time series, 120 frames 3.68 s apart");
same("the read-back line in the file's own unit", S["words min"], "Time series, 3 frames 10 min apart");
same("an interval not stated", S["words none"], "Time series, 120 frames, their interval not stated");
same("the representative's sentence", S["sentence"], "The representative image is a time series, 5 frames 60 s apart");
same("an interval in minutes, in seconds", S["interval min"], "30.000000");
same("an interval in milliseconds, in seconds", S["interval ms"], "0.250000");
same("an interval in seconds", S["interval sec"], "2.000000");
same("no interval stated", S["interval none"], "0.000000");
same("an interval in minutes, in words", S["words of min"], "0.5 min");
same("an interval in milliseconds, in words", S["words of ms"], "250 ms");
same("an interval in seconds, in words", S["words of sec"], "2 s");
same("no interval stated, in words", S["words of none"], "");
same("a unit not known here, as the file states it", S["words of odd"], "3 yr");
same("an ImageJ TIFF read as seconds: its own minutes put back", S["kept min"], "0.5 s|0.5 min|30.000000");
same("an ImageJ TIFF whose interval was lost: put back", S["kept lost"], "|0.5 min");
same("a file that states no interval is left as it is", S["kept none"], "");
// The frame cut
same("frame 1 cut, the series kept: 4 channels, 1 slice, 1 frame, Original Image, two images, _TSeries open", S["plane kept"], "4,1,1,Original Image,2,1");
var d1 = pixelsDiffer(fileP1, planes, 0);
if (d1 === 0) ok("frame 1's pixels"); else no(d1 < 0 ? "the frame was not saved" : "the frame's pixels differ from frame 1's in " + d1 + " places");
same("frame 1 cut, the series closed", S["plane alone"], "Original Image,1");
same("a one-channel series: its frame 1", S["one plane"], "1,1,1,Original Image,1");
var d2 = pixelsDiffer(fileP2, one, 0);
if (d2 === 0) ok("a one-channel series' frame 1 pixels"); else no(d2 < 0 ? "the one-channel frame was not saved" : "the one-channel frame differs from frame 1 in " + d2 + " places");
same("a flat image left as it is", S["flat left"], "1,1");
// The drift pair
same("the corrections from the harness: drift=keep, nothing and correct, a one-channel series its drift alone, a flat image no drift kept, Deterministic offset with drift=keep, then corrections= drift, channels and both, and Calculate offset never asked", S["drift pair"],
	"random,0,1;random,0,0;random,0,0;random,1,0;random,0,0;apply,0,1;random,1,0;apply,0,1;random,0,0;calculate,0,0;");

// The matches on the made series
function rows(text, chan) {
	var out = [], parts = (text || "").split(";");
	for (var i = 0; i < parts.length; i++) {
		if (parts[i] === "") continue;
		var v = parts[i].split(",");
		var r = { x: parseInt(v[0], 10), y: parseInt(v[1], 10), sx: parseFloat(v[2]), sy: parseFloat(v[3]), how: parseInt(v[4], 10), from: parseInt(v[5], 10) };
		if (chan) r.m = parseFloat(v[6]);
		out.push(r);
	}
	return out;
}
// What should be found: the correction is the move undone. A frame not clear holds the frame it took
function nearestClear(clear, t) {
	if (clear[t]) return t;
	for (var d = 1; d < clear.length; d++) {
		if (t - d >= 0 && clear[t - d]) return t - d;
		if (t + d < clear.length && clear[t + d]) return t + d;
	}
	return 0;
}
var clearD = [], clear2 = [], clear3 = [];
for (var t2 = 0; t2 < T; t2++) {
	clearD.push(!isNoise(0, t2));
	clear2.push(!isNoise(0, t2) && !isNoise(1, t2));
	clear3.push(!isNoise(0, t2));
}
var wantD = [], wantC = [];
for (var t3 = 0; t3 < T; t3++) {
	var fD = nearestClear(clearD, t3);
	wantD.push([-DRIFT[fD][0], -DRIFT[fD][1], clearD[t3] ? 1 : 0, fD + 1]);
}
for (var c3 = 0; c3 < NC; c3++) {
	for (var t4 = 0; t4 < T; t4++) {
		if (c3 === 0 || c3 == 3) { wantC.push(null); continue; }
		var cl = (c3 == 1) ? clear2 : clear3, sh = (c3 == 1) ? CH2 : CH3, f4 = nearestClear(cl, t4);
		wantC.push([-sh[f4][0], -sh[f4][1], cl[t4] ? 1 : 0, f4 + 1]);
	}
}
same("Per-image offset: the reference passes the gate", S["ref why"], "");
same("a reference that failed the gate on frame 1, in words", S["ref why fails"], "Too little structure in the reference channel's frame 1 to match its frames to");
same("Per-image offset: no refusal", S["A why"], "");
same("the drift measured: the reference, every other channel not aligned until matched", S["A roles drift"], "0,2,2,2,");
same("each frame's channels: 2 by its maximum and 3 by its minimum matched, 4 (no kind, gated) not", S["A roles"], "0,1,1,2,");
same("nothing left open but the series", S["A left open"], "1,0,0,0,0");
var A = rows(S["A drift"]), AC = rows(S["A chan"], true);
function checkDrift(what, got) {
	if (got.length != T) { no(what + ": " + got.length + " frames stored, not " + T); return; }
	var off = 0, worst = 0;
	for (var i = 0; i < T; i++) {
		var w = wantD[i], a = got[i];
		if (a.x != w[0] || a.y != w[1] || a.how != w[2] || a.from != w[3]) { off++; print("    drift frame " + (i + 1) + ": " + a.x + "," + a.y + " how " + a.how + " from " + a.from + ", not " + w.join(",")); }
		worst = Math.max(worst, Math.abs(a.sx - w[0]), Math.abs(a.sy - w[1]));
	}
	if (off === 0) ok(what); else no(what + ": " + off + " of " + T + " frames not found to the pixel, or not filled from the nearest clear frame (above)");
	if (worst <= 0.25) ok(what + ", sub-pixel"); else no(what + ": a sub-pixel shift is " + worst + " px from the whole move");
}
checkDrift("the drift: the reference channel's frames matched to its frame 1, frame 4 (noise) the earlier of frames 3 and 5", A);
function checkChan(what, got) {
	if (got.length != NC * T) { no(what + ": " + got.length + " slots stored, not " + NC * T); return; }
	var off = 0, worst = 0, low = 0, other = 0;
	for (var i = 0; i < NC * T; i++) {
		var w = wantC[i], a = got[i];
		if (w === null) {
			if (a.how != 2) other++;
			continue;
		}
		if (a.x != w[0] || a.y != w[1] || a.how != w[2] || a.from != w[3]) { off++; print("    channel " + (Math.floor(i / T) + 1) + " frame " + (i % T + 1) + ": " + a.x + "," + a.y + " how " + a.how + " from " + a.from + ", not " + w.join(",")); }
		worst = Math.max(worst, Math.abs(a.sx - w[0]), Math.abs(a.sy - w[1]));
		if (w[2] == 1 && a.m < 2) low++;
	}
	if (off === 0) ok(what); else no(what + ": " + off + " frames not found to the pixel, or not filled from the nearest clear frame (above)");
	if (worst <= 0.25) ok(what + ", sub-pixel"); else no(what + ": a sub-pixel shift is " + worst + " px from the whole move");
	if (low === 0) ok(what + ", margins"); else no(what + ": " + low + " clear frames with a candidate margin under 2");
	if (other === 0) ok(what + ", the reference and channel 4 unmeasured"); else no(what + ": " + other + " slots of the reference or channel 4 measured");
}
checkChan("each frame's channels matched to the reference channel of that frame, a different shift in each frame", AC);
same("the matches as text, their frames", S["A pack frames"], "6");
same("the matches read back the same", S["A unpack"], "1|" + S["A pack"]);
same("text for another channel count does not read", S["bad pack channels"], "-1");
same("text with too few frames does not read", S["bad pack frames"], "-1");
same("text that is not matches does not read", S["bad pack text"], "-1");
same("matches with a number that does not read are refused", S["bad unpack"], "0");
same("matches whose Keep drift does not read are refused", S["bad unpack kept"], "0");

// The drift's largest step on the made series, from the drift as found
function largest(P) {
	var st = 0, at = 2, tot = 0, tat = 1;
	for (var i = 1; i < P.length; i++) {
		var dx = P[i].sx - P[i - 1].sx, dy = P[i].sy - P[i - 1].sy, s = Math.sqrt(dx * dx + dy * dy);
		if (s > st) { st = s; at = i + 1; }
		var v = Math.sqrt(P[i].sx * P[i].sx + P[i].sy * P[i].sy);
		if (v > tot) { tot = v; tat = i + 1; }
	}
	return [st, at, tot, tat];
}
var LA = largest(A), LG = (S["A largest numbers"] || "").split(",");
if (LG.length == 4 && Math.abs(parseFloat(LG[0]) - LA[0]) < 1e-4 && parseInt(LG[1], 10) == LA[1] && Math.abs(parseFloat(LG[2]) - LA[2]) < 1e-4 && parseInt(LG[3], 10) == LA[3]) ok("the drift's largest step and total");
else no("the drift's largest step and total: [" + S["A largest numbers"] + "], not [" + LA.join(",") + "]");
var lw = /^The drift's largest step: (\d+\.\d) px, between frames (\d+) and (\d+)\. Its largest total: (\d+\.\d) px, at frame (\d+)$/.exec(S["A largest"] || "");
if (lw && Math.abs(parseFloat(lw[1]) - LA[0]) <= 0.05001 && parseInt(lw[2], 10) == LA[1] - 1 && parseInt(lw[3], 10) == LA[1] && Math.abs(parseFloat(lw[4]) - LA[2]) <= 0.05001 && parseInt(lw[5], 10) == LA[3]) ok("the drift's largest step in words");
else no("the drift's largest step in words: [" + S["A largest"] + "]");
// The result screen's drift line for the record's (DriftLargestWords): the
// same numbers, the largest total first
function screenDrift(words) {
	var m = /^The drift's largest step: (\S+) px, between frames (\d+) and (\d+)\.( Frames? .*, so this is the step as corrected\.)? Its largest total: (\S+) px, at frame (\d+)$/.exec(words || "");
	if (!m) return "no drift line for [" + words + "]";
	return "Largest drift " + m[5] + " px, at frame " + m[6] + ". Largest step " + m[1] + " px, frames " + m[2] + " to " + m[3] + (m[4] ? ", as corrected" : "");
}
same("the result screen's lines", S["A measured"], "Measured on frame 1 of 6|" + screenDrift(S["A largest"])
	+ "|Channel 2 (GFP): 2 of 6 frames use another frame's shift|Channel 3 (RFP): 1 of 6 frames uses another frame's shift");

// The moves, from the matches as kept
// The pack's channel entries: x, y, sub-pixel x and y, margin, how, from
function packChan(text) {
	var out = [], parts = (text || "").split(";");
	for (var i = 0; i < parts.length; i++) {
		if (parts[i] === "") continue;
		var v = parts[i].split(",");
		out.push({ x: parseInt(v[0], 10), y: parseInt(v[1], 10), sx: parseFloat(v[2]), sy: parseFloat(v[3]), m: parseFloat(v[4]), how: parseInt(v[5], 10), from: parseInt(v[6], 10) });
	}
	return out;
}
var P = (S["A pack"] || "").split("|"), PD = rows(P[3]), PC = packChan(P[4]);
function whole(v) { var w = Math.floor(Math.abs(v) + 0.5); return (v < 0) ? -w : w; }
var ON = [false, true, true, false];
function wantMoves(kind) {
	var Bx = [0, 2, -1, 0], By = [0, 0, 3, 1], Fx = [0, 1.25, -0.5, 0], Fy = [0, 0.125, 2, -1], out = [];
	for (var c = 0; c < NC; c++) {
		for (var t = 0; t < T; t++) {
			var d = PD[t], m = PC[c * T + t], on = ON[c];
			if (kind == "integer") out.push([whole(d.sx) + (on ? m.x : 0), whole(d.sy) + (on ? m.y : 0)]);
			else if (kind == "decimal") out.push([Math.round((d.sx + (on ? m.sx : 0)) * 1000) / 1000, Math.round((d.sy + (on ? m.sy : 0)) * 1000) / 1000]);
			else if (kind == "kept") out.push([on ? m.x : 0, on ? m.y : 0]);
			else if (kind == "apply") out.push([d.x + Bx[c], d.y + By[c]]);
			else if (kind == "drift alone") out.push([whole(d.sx), whole(d.sy)]);
			else if (kind == "drift alone decimal") out.push([Math.round(d.sx * 1000) / 1000, Math.round(d.sy * 1000) / 1000]);
			else out.push([Math.round((d.sx + Fx[c]) * 1000) / 1000, Math.round((d.sy + Fy[c]) * 1000) / 1000]);
		}
	}
	return out;
}
function wantCrop(mv) {
	var l = 0, r = 0, t = 0, b = 0, part = 0;
	for (var i = 0; i < mv.length; i++) {
		l = Math.max(l, mv[i][0]); r = Math.max(r, -mv[i][0]); t = Math.max(t, mv[i][1]); b = Math.max(b, -mv[i][1]);
		if (mv[i][0] != Math.round(mv[i][0]) || mv[i][1] != Math.round(mv[i][1])) part = 1;
	}
	if (part) return [Math.floor(l) + 2, Math.floor(r) + 2, Math.floor(t) + 2, Math.floor(b) + 2].join(",");
	return [Math.ceil(l), Math.ceil(r), Math.ceil(t), Math.ceil(b)].join(",");
}
function movesText(mv) {
	var s = "";
	for (var i = 0; i < mv.length; i++) s += mv[i][0].toFixed(6) + "," + mv[i][1].toFixed(6) + ";";
	return s;
}
var KINDS = [["integer", "Align to integer: the drift's sub-pixel shift rounded plus the channel's whole answer in that frame"],
	["decimal", "Align to decimal: the drift's and the channel's sub-pixel shifts added, to the thousandth"],
	["kept", "Keep drift: each channel's whole answer alone, the reference not moved"],
	["apply", "Deterministic offset: the drift's whole pixels plus the stored offset"],
	["apply decimal", "Deterministic offset in decimal: the drift's sub-pixel shift plus the stored offset"],
	["drift alone", "Drift correction alone: every channel, the brightfield channel 4 too, moved by the drift's whole pixels, frame for frame"],
	["drift alone decimal", "Drift correction alone in decimal: every channel, the brightfield channel 4 too, moved by the drift's sub-pixel shift, frame for frame"]];
for (var kk = 0; kk < KINDS.length; kk++) {
	var kind = KINDS[kk][0], wm = wantMoves(kind), got = (S["moves " + kind] || "").split(";"), off = 0;
	if (PD.length != T || PC.length != NC * T) { no("the kept matches do not read (" + PD.length + " frames, " + PC.length + " slots)"); break; }
	for (var i4 = 0; i4 < NC * T; i4++) {
		var g4 = (got[i4] || "").split(",");
		if (!(Math.abs(parseFloat(g4[0]) - wm[i4][0]) <= 1e-6) || !(Math.abs(parseFloat(g4[1]) - wm[i4][1]) <= 1e-6)) off++;
	}
	if (off === 0) ok(KINDS[kk][1]); else no(KINDS[kk][1] + ": " + off + " of " + NC * T + " moves differ");
	same(kind + ": the series' crop, the largest move each way", S["moves " + kind + " crop"], wantCrop(wm));
}
// Drift correction alone: the drift as with both ticked, frame for frame, and no channel by its own answer
same("Drift correction alone: no refusal", S["O why"], "");
same("Drift correction alone: the reference, every other channel not aligned", S["O roles"], "0,2,2,2,");
same("Drift correction alone: the drift measured equal frame for frame to the both-ticked run's", S["O drift"], S["A drift"]);
same("Drift correction alone: no channel moves by its own answer, channel 4 read as brightfield", S["O applied"], "0,0,0,0,1");
var oa = (S["moves drift alone"] || "").split(";"), oaOff = 0;
for (var oc = 1; oc < NC; oc++) for (var ot = 0; ot < T; ot++) if (oa[oc * T + ot] !== oa[ot]) oaOff++;
if (oa.length > NC * T - 1 && oaOff === 0) ok("Drift correction alone: the brightfield channel and every other moved exactly as the reference, frame for frame");
else no("Drift correction alone: " + oaOff + " moves differ from the reference's in the same frame");
var wi = wantMoves("integer");
same("Align to integer: within each frame channel 2 moves against the reference by its whole answer exactly",
	(function () { var o = []; for (var t = 0; t < T; t++) o.push((wi[T + t][0] - wi[t][0]) + "," + (wi[T + t][1] - wi[t][1])); return o.join(";"); })(),
	(function () { var o = []; for (var t = 0; t < T; t++) o.push(PC[T + t].x + "," + PC[T + t].y); return o.join(";"); })());
function closeTo(what, got, want) {
	var g = (got || "").split(","), fine = g.length == want.length;
	for (var i = 0; i < want.length && fine; i++) if (!(Math.abs(parseFloat(g[i]) - want[i]) <= 2e-6)) fine = false;
	if (fine) ok(what); else no(what + ": [" + got + "], not [" + want.join(",") + "]");
}
closeTo("Align to integer: channel 2 recorded as moved by frame 1's answer, its leftover the sub-pixel part", S["integer recorded 2"], [PC[T].x, PC[T].y, PC[T].sx - PC[T].x, PC[T].sy - PC[T].y, 1]);
closeTo("Align to integer: channel 3 recorded the same", S["integer recorded 3"], [PC[2 * T].x, PC[2 * T].y, PC[2 * T].sx - PC[2 * T].x, PC[2 * T].sy - PC[2 * T].y, 1]);
same("a channel not matched keeps its recorded shift", S["integer recorded 4"], "0.000000,0.000000,0.000000,0.000000,0");
closeTo("Align to decimal: channel 2 recorded as moved by frame 1's sub-pixel answer, no leftover", S["decimal recorded 2"],
	[Math.round(PC[T].sx * 1000) / 1000, Math.round(PC[T].sy * 1000) / 1000, 0, 0, 1]);

// What moves by its own match
same("moved by its own match: channels 2 and 3, not the reference or channel 4", S["applied"], "0,1,1,0");
same("a channel not aligned at review does not move by its own match", S["applied unshifted"], "0");
same("Many images: a channel not aligned at review is not matched", S["roles known"], "0,1,2,2,");
same("Single image, before the result screen: every channel with a kind is matched", S["roles not known"], "0,1,1,2,");
same("matched again, the same answers", S["not known chan"], S["A chan"]);
same("a channel with no kind is not matched", S["roles no kind"], "0,1,2,2,");
same("a channel that failed the gate on frame 1 is not matched", S["roles gated"], "0,2,1,2,");

// Frame 1 not clear on the made series
var F1 = rows(S["frame 1 two chan"], true), f1Off = 0;
if (F1.length == NC * T && AC.length == NC * T) {
	for (var i8 = 0; i8 < NC * T; i8++) {
		var a8 = F1[i8], b8 = (i8 == T) ? AC[T + 1] : AC[i8], wHow = (i8 == T) ? 4 : b8.how;
		if (a8.x != b8.x || a8.y != b8.y || a8.sx != b8.sx || a8.sy != b8.sy || a8.how != wHow || a8.from != b8.from) f1Off++;
	}
}
if (F1.length == NC * T && f1Off === 0) ok("frame 1 whose 2D answer has two likely shifts takes frame 2's, the rest as before");
else no("frame 1 not clear: " + f1Off + " slots differ from frame 2's answer and the rest as before");
same("frame 1 not clear: the result screen says so", S["frame 1 two measured"], "Measured on frame 1 of 6|" + screenDrift(S["A largest"])
	+ "|Channel 2 (GFP): 3 of 6 frames use another frame's shift. If aligned, frame 1 uses frame 2's (two likely shifts)|Channel 3 (RFP): 1 of 6 frames uses another frame's shift");

// The record's lines on the made series
var cropI = wantCrop(wi).split(",");
same("the record's lines", S["A lines"], "  Drift: corrected, measured on Channel 1 (DAPI)|"
	+ "  " + S["A largest"] + "|"
	+ "  The drift: 1 frame took the nearest clear frame's answer: frame 4|"
	+ "  Channel 1 (DAPI): the reference channel|"
	+ "  Channel 2 (GFP): matched to the reference channel in every frame. 2 frames took the nearest clear frame's answer: frames 4 and 5|"
	+ "  Channel 3 (RFP): matched to the reference channel in every frame. 1 frame took the nearest clear frame's answer: frame 4|"
	+ "  Channel 4 (BF): not aligned|"
	+ "  Crop: " + cropI[0] + " px from the left, " + cropI[1] + " from the right, " + cropI[2] + " from the top and " + cropI[3] + " from the bottom, the largest move each way, the same on every frame|");

// Frame drift.csv: the header once, a row per channel and frame of each series
function csvSplit(line) {
	var out = [], cur = "", inQ = false;
	for (var i = 0; i < line.length; i++) {
		var ch = line.charAt(i);
		if (inQ) {
			if (ch == "\"" && line.charAt(i + 1) == "\"") { cur += "\""; i++; }
			else if (ch == "\"") inQ = false;
			else cur += ch;
		} else if (ch == "\"") inQ = true;
		else if (ch == ",") { out.push(cur); cur = ""; }
		else cur += ch;
	}
	out.push(cur);
	return out;
}
var header = constant(prog, "FRAME_DRIFT_HEADER").replace(/^var FRAME_DRIFT_HEADER = "/, "").replace(/";$/, "");
function near(text, v) { return text !== "" && Math.abs(parseFloat(text) - v) <= 0.0005; }
function driftSource(t) {
	if (t === 0) return "Frame 1";
	if (!clearD[t]) return "Nearest clear frame " + wantD[t][3] + ", too little structure";
	return "Measured";
}
function matchSource(c, t) {
	if (c === 0) return "Reference channel";
	if (c == 3) return "Not aligned";
	var w = wantC[c * T + t];
	if (w[2] != 1) return "Nearest clear frame " + w[3] + ", too little structure";
	return "Measured";
}
function checkCsv(what, path, nSeries, kind, want) {
	if (!new java.io.File(path).isFile()) { no(what + ": Frame drift.csv was not written"); return; }
	var dl = read(path).replace(/\r/g, "").replace(/\n+$/, "").split("\n");
	same(what + ": the header", dl[0], header);
	same(what + ": a row per channel and frame, the header once", "" + dl.length, "" + (1 + nSeries * NC * T));
	var nBad = 0;
	for (var n5 = 0; n5 < nSeries * NC * T && n5 + 1 < dl.length; n5++) {
		var f5 = csvSplit(dl[n5 + 1]), s5 = Math.floor(n5 / (NC * T)), i5 = n5 % (NC * T), c5 = Math.floor(i5 / T), t5 = i5 % T, d5 = PD[t5], m5 = PC[i5];
		var exp = [s5 ? "folder/b, c.tif" : "a.tif", s5 ? "3" : "1", "" + (c5 + 1), "" + (t5 + 1)];
		var fine = f5.length == 14;
		// The slice measured: empty, a series without z slices
		if (fine && f5[13] !== "") fine = false;
		for (var e5 = 0; e5 < 4 && fine; e5++) if (f5[e5] != exp[e5]) fine = false;
		if (kind == "kept") {
			if (fine && (f5[4] !== "" || f5[5] !== "" || f5[6] != "Kept")) fine = false;
		} else {
			if (fine && (!near(f5[4], d5.sx) || !near(f5[5], d5.sy) || f5[6] != driftSource(t5))) fine = false;
		}
		if (kind == "stored") {
			if (fine && c5 > 0 && (f5[7] != "" + [0, 2, -1, 0][c5] || f5[8] != "" + [0, 0, 3, 1][c5] || f5[9] !== "" || f5[10] != "Stored offset")) fine = false;
			if (fine && c5 === 0 && (f5[7] !== "" || f5[10] != "Reference channel")) fine = false;
		} else if (ON[c5]) {
			if (fine && (!near(f5[7], m5.sx) || !near(f5[8], m5.sy) || (wantC[i5][2] == 1 ? !near(f5[9], m5.m) : f5[9] !== "") || f5[10] != matchSource(c5, t5))) fine = false;
		} else {
			if (fine && (f5[7] !== "" || f5[8] !== "" || f5[9] !== "" || f5[10] != matchSource(c5, t5))) fine = false;
		}
		if (fine && (f5[11] != "" + want[i5][0] || f5[12] != "" + want[i5][1])) fine = false;
		if (!fine) { nBad++; if (nBad < 4) print("    row " + (n5 + 2) + ": " + dl[n5 + 1]); }
	}
	if (nBad === 0) ok(what + ": the rows"); else no(what + ": " + nBad + " rows are not as matched and moved (above)");
}
checkCsv("Frame drift.csv", drift, 2, "integer", wi);
checkCsv("Frame drift.csv, Keep drift", driftK, 1, "kept", wantMoves("kept"));
checkCsv("Frame drift.csv, Deterministic offset", driftD, 1, "stored", wantMoves("apply"));

// Keep drift on the made series
same("Keep drift: no refusal", S["K why"], "");
var KD = rows(S["K drift"]), kOff = 0;
for (var t7 = 0; t7 < KD.length; t7++) if (KD[t7].x !== 0 || KD[t7].y !== 0 || KD[t7].sx !== 0 || KD[t7].how != 2 || KD[t7].from != t7 + 1) kOff++;
if (KD.length == T && kOff === 0) ok("Keep drift: no drift measured"); else no("Keep drift: " + kOff + " frames' drift measured");
same("Keep drift: the channels still matched", S["K roles"], "0,1,1,2,");
same("Keep drift: each frame's channels the same answers", S["K chan"], S["A chan"]);
same("Keep drift kept with the matches", S["K pack kept"], "6|1|");
same("Keep drift: the result screen's lines", S["K measured"], "Measured on frame 1 of 6|Drift is not corrected"
	+ "|Channel 2 (GFP): 2 of 6 frames use another frame's shift|Channel 3 (RFP): 1 of 6 frames uses another frame's shift");
same("Keep drift: the record's lines", S["K lines"], "  Drift: kept, no frame moved by it|"
	+ "  Channel 1 (DAPI): the reference channel|"
	+ "  Channel 2 (GFP): matched to the reference channel in every frame. 2 frames took the nearest clear frame's answer: frames 4 and 5|"
	+ "  Channel 3 (RFP): matched to the reference channel in every frame. 1 frame took the nearest clear frame's answer: frame 4|"
	+ "  Channel 4 (BF): not aligned|");
same("Keep drift: no frame at the edge", S["K edge"], "0");

// Deterministic offset
same("Deterministic offset: no refusal", S["D why"], "");
same("Deterministic offset: the reference, every other channel the stored offset", S["D roles"], "0,3,3,3,");
same("Deterministic offset: the same drift as Per-image offset", S["D drift"], S["A drift"]);
same("Deterministic offset: the record's lines", S["D lines"], "  Drift: corrected, measured on Channel 1 (DAPI)|"
	+ "  " + S["A largest"] + "|"
	+ "  The drift: 1 frame took the nearest clear frame's answer: frame 4|"
	+ "  Channel 1 (DAPI): the reference channel|"
	+ "  Channel 2 (GFP): the stored offset in every frame|"
	+ "  Channel 3 (RFP): the stored offset in every frame|"
	+ "  Channel 4 (BF): the stored offset in every frame|");
same("a reference with too little structure on frame 1 is refused", S["R why"], "Too little structure in the reference channel's frame 1 to match its frames to");

// The clear rule and the fill
same("clear: at the edge, two likely shifts under the margin, clear at the margin and above, the edge first", S["how"], "3,4,1,1,3");
same("the fill: frame 1 takes the nearest clear frame, a tie the earlier, the edge the nearest, the other channel untouched", S["fill"],
	"9,9,9.00,9.00,1;9,9,9.00,9.00,2;9,9,9.00,9.00,3;9,9,9.00,9.00,4;9,9,9.00,9.00,5;"
	+ "10,-10,10.25,-9.50,2;10,-10,10.25,-9.50,2;10,-10,10.25,-9.50,2;30,-30,30.25,-29.50,4;30,-30,30.25,-29.50,4;");
same("the fill with no clear frame: frame 1's answer in every frame", S["fill none"], "5,-5,5.10,-5.10,1;5,-5,5.10,-5.10,1;5,-5,5.10,-5.10,1;");

// By hand: frame 1 not clear, no clear frame, the drift at the edge
same("by hand: the drift filled", S["E drift"], "0,0,0.000000,0.000000,1,1;3,4,3.000000,4.000000,1,2;3,4,3.000000,4.000000,0,2;6,8,6.000000,8.000000,1,4;6,8,6.000000,8.000000,3,4;");
same("by hand: the channels filled", S["E chan"], "0,0,0.000000,0.000000,2,1,0.000000;0,0,0.000000,0.000000,2,2,0.000000;0,0,0.000000,0.000000,2,3,0.000000;0,0,0.000000,0.000000,2,4,0.000000;0,0,0.000000,0.000000,2,5,0.000000;"
	+ "1,0,1.200000,0.000000,4,2,0.000000;1,0,1.200000,0.000000,1,2,0.000000;2,0,2.200000,0.000000,1,3,0.000000;2,0,2.200000,0.000000,0,3,0.000000;3,0,3.200000,0.000000,1,5,0.000000;"
	+ "5,0,5.200000,0.000000,4,1,0.000000;5,0,5.200000,0.000000,4,1,0.000000;5,0,5.200000,0.000000,3,1,0.000000;5,0,5.200000,0.000000,0,1,0.000000;5,0,5.200000,0.000000,4,1,0.000000;");
var E_LARGEST = "The drift's largest step: 5.0 px, between frames 1 and 2. Its largest total: 10.0 px, at frame 4";
same("by hand: the record's lines", S["E lines"], "  Drift: corrected, measured on Channel 1 (A)|"
	+ "  " + E_LARGEST + "|"
	+ "  The drift: 2 frames took the nearest clear frame's answer: frames 3 and 5|"
	+ "  1 frame's drift sat at the edge of the 30 px search range. To measure it, widen the search range on the channel screen|"
	+ "  Channel 1 (A): the reference channel|"
	+ "  Channel 2: matched to the reference channel in every frame. 2 frames took the nearest clear frame's answer: frames 1 and 4. Frame 1 took frame 2's, its own two likely shifts|"
	+ "  Channel 3 (C): matched to the reference channel in every frame. No frame matched clearly, so frame 1's answer stands in every frame|");
same("by hand: the result screen's lines", S["E measured"], "Measured on frame 1 of 5|" + screenDrift(E_LARGEST)
	+ "|Channel 2: 2 of 5 frames use another frame's shift. If aligned, frame 1 uses frame 2's (two likely shifts)"
	+ "|Channel 3 (C): no frame matched clearly, so every frame uses frame 1's shift");
same("by hand: the drift's source in words", S["E drift source"], "Frame 1|Measured|Nearest clear frame 2, too little structure|Nearest clear frame 4, at the search edge|Frame 1|Not corrected");
same("by hand: the match's source in words", S["E match source"], "Reference channel|Nearest clear frame 2, two likely shifts|Measured|Nearest clear frame 3, too little structure|Frame 1's answer, no clear frame, two likely shifts|Not aligned");
same("by hand: the clear frames and the drift at the edge", S["E counts"], "3,0,2,1");
same("the frames that took another's, listed", S["E list"], "frames 1 and 4");
same("one frame that took another's, listed", S["E list one"], "frame 3");
same("many frames that took another's, the first 20 listed", S["E list long"], "frames 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20 and 5 more");
same("no clear drift frame: not corrected, in words", S["N largest"], "No frame's drift matched clearly, so the drift is not corrected");
same("no clear drift frame: the record says so", S["N lines"], "  Drift: measured on Channel 1 (A). No frame's drift matched clearly, so the drift is not corrected|"
	+ "  1 frame's drift sat at the edge of the 30 px search range. To measure it, widen the search range on the channel screen|"
	+ "  Channel 1 (A): the reference channel|"
	+ "  Channel 2: matched to the reference channel in every frame. 2 frames took the nearest clear frame's answer: frames 1 and 4. Frame 1 took frame 2's, its own two likely shifts|"
	+ "  Channel 3 (C): matched to the reference channel in every frame. No frame matched clearly, so frame 1's answer stands in every frame|");

// The integer rule by hand: the drift's sub-pixel shift rounded, never its whole answer, plus the
// channel's whole answer, never its sub-pixel shift rounded, and never the two sub-pixel shifts
// added then rounded
same("Align to integer: WholeOf(drift sub-pixel) + the channel's whole answer", S["rule integer"],
	"0.000000,0.000000;0.000000,0.000000;1.000000,-1.000000;2.000000,-1.000000;0.000000,0.000000;3.000000,2.000000;");
same("Align to integer by hand: the crop", S["rule integer crop"], "3,0,2,1");
same("Align to integer by hand: recorded as moved by frame 1's whole answer, its leftover the rest", S["rule recorded"], "2.000000,-1.000000,-0.550000,-0.200000,1");
same("Align to decimal by hand: the sub-pixel shifts added", S["rule decimal"],
	"0.000000,0.000000;0.450000,0.300000;0.600000,-0.700000;1.450000,-1.200000;0.850000,0.650000;2.900000,1.900000;");
same("Align to decimal by hand: the crop, whole pixels plus 2", S["rule decimal crop"], "4,2,3,3");
same("Align to decimal by hand: recorded as moved by frame 1's sub-pixel answer, no leftover", S["rule decimal recorded"], "1.450000,-1.200000,0.000000,0.000000,1");
same("Keep drift by hand: the channel's whole answer alone", S["rule kept"],
	"0.000000,0.000000;0.000000,0.000000;0.000000,0.000000;2.000000,-1.000000;0.000000,0.000000;2.000000,3.000000;");
same("Deterministic offset by hand: the drift's whole answer plus the stored offset", S["rule apply"],
	"0.000000,0.000000;1.000000,0.000000;0.000000,-1.000000;3.000000,-2.000000;4.000000,-2.000000;3.000000,-3.000000;");

// The record's how lines
same("how, one channel", S["how one"], "  One channel: drift only, with no channel to align it to|  The drift: every frame matched to its frame 1, never to the frame before|");
same("how, Per-image offset", S["how random"], "  The drift: every frame matched to the reference channel's frame 1, never to the frame before, moving every channel of the frame|"
	+ "  The channels: in every frame each matched to the reference channel of that frame, by the kind chosen on frame 1|"
	+ "  Each plane moved once, by its frame's drift and its channel's move in that frame added|");
same("how, Deterministic offset with Keep drift: each plane by its channel's move alone", S["how apply kept"], "  The drift: not corrected, Drift correction not chosen. No frame moved by it|"
	+ "  The channels: the stored offset in every frame|"
	+ "  Each plane moved once, by its channel's move in that frame|");
same("how, Per-image offset with Keep drift", S["how random kept"], "  The drift: not corrected, Drift correction not chosen. No frame moved by it|"
	+ "  The channels: in every frame each matched to the reference channel of that frame, by the kind chosen on frame 1|"
	+ "  Each plane moved once, by its channel's move in that frame|");
same("an OME-TIFF's aligned name without .ome, kept where another file would take the name", S["ome names"], "a|b.ome|b|c|d|e.ome|g.ome|G|h|");

// What a series took, warned on when more than half the frames after frame 1 did
same("the made series warns of nothing: 1 frame of 5 taken for the drift and for channel 2", S["A warn"], "");
same("exactly half taken is not warned, a channel with no clear frame is", S["E warn"], "Channel 3 (C) was clear on no frame, so frame 1's answer stands in every frame");
same("a channel with exactly half taken is not warned either", S["E warn half channel"], "Channel 3 (C) was clear on no frame, so frame 1's answer stands in every frame");
same("a drift with no clear frame is warned", S["N warn"], "The drift was clear on no frame after frame 1, so it is not corrected|Channel 3 (C) was clear on no frame, so frame 1's answer stands in every frame");
var H_WARN = "The drift was clear on 1 of 4 frames after frame 1. The other 3 took the nearest clear frame's answer|Channel 2 was clear on 1 of 4 frames after frame 1. The other 3 took the nearest clear frame's answer|Channel 3 (C) was clear on no frame after frame 1, so each took frame 1's answer";
same("more than half taken, the drift and each channel", S["H warn"], H_WARN);
same("the plot's, from the matches as kept", S["H plot"], H_WARN);
same("the tally of one series: the drift's line, each channel's move over the frames, its frames taken, the series warned", S["H tally"],
	"The drift: corrected. Clear on 1 of the 4 frames after frame 1, the other 3 took the nearest clear frame's answer. As corrected, each frame at the answer it took, its largest total 5.0 px and largest step 5.0 px"
	+ "|x 0 to 3, y 0 to 4 px over the frames|x 1 to 6, y 0 to 4 px over the frames|x 5 to 8, y 0 to 4 px over the frames|5,3,5,4|1|h.tif|" + H_WARN.split("|").join("/"));
same("the tally of two series, one not corrected", S["HN tally"],
	"The drift: corrected. Clear on 1 of the 4 frames after frame 1 over 1 series, the other 3 took the nearest clear frame's answer. As corrected, each frame at the answer it took, its largest total 5.0 px and largest step 5.0 px. Not corrected in 1 series, no frame after frame 1 matched clearly|2|h.tif, n.tif");
same("frames taken: frame 1 keeping its own answer, no frame clear, is not counted, the list the same", S["E taken"], "2,4,0|frames 2, 3, 4 and 5");
same("a series in both groups: its drift not corrected, a channel taken on most frames", S["HN none"], "1|n.tif|1");
same("the record's two groups, each its own words, before the heading and its list", S["HN record"],
	"|Series that took another frame's answer on more than half the frames after frame 1, for the drift or a channel: 2 of 2, h.tif, n.tif"
	+ "|Series whose drift was clear on no frame after frame 1, so it is not corrected: 1 of 2, n.tif||Each time series written, its matches and its own crop|");
same("a series whose drift is not corrected, its channels clear, is not counted as taking another frame's answer", S["G tally"],
	"0||1|g.tif|0|The drift: not corrected, no frame after frame 1 matched clearly");
same("its record line says only that its drift is not corrected", S["G record"],
	"|Series whose drift was clear on no frame after frame 1, so it is not corrected: 1 of 1, g.tif||Each time series written, its matches and its own crop|");
same("the summary's drift clear on every frame: its largest total and step as corrected, no frame taken", S["C tally"],
	"The drift: corrected, clear on every frame after frame 1. As corrected, its largest total 5.0 px and largest step 5.0 px");
same("the drift's largest step beside a frame that took another frame's answer is the step as corrected", S["L step"],
	"The drift's largest step: 8.0 px, between frames 3 and 4. Its largest total: 9.0 px, at frame 4"
	+ "|The drift's largest step: 8.0 px, between frames 3 and 4. Frame 3 took frame 2's answer, so this is the step as corrected. Its largest total: 9.0 px, at frame 4"
	+ "|The drift's largest step: 8.0 px, between frames 3 and 4. Frames 3 and 4 took other frames' answers, so this is the step as corrected. Its largest total: 9.0 px, at frame 4"
	+ "|The drift's largest step: 9.0 px, between frames 2 and 3. Frame 3 took frame 4's answer, so this is the step as corrected. Its largest total: 9.0 px, at frame 3");
same("the tally with Keep drift", S["kept tally"], "The drift: not corrected, Drift correction not chosen. No frame moved by it");
same("the tally of a series whose drift had no clear frame", S["N tally"], "The drift: not corrected, no frame after frame 1 matched clearly");
// The made series, written twice: its drift, each channel's range, the frames taken
(function() {
	var mv = (S["moves integer"] || "").split(";"), lo = [], hi = [], first = [], varies = [];
	for (var c = 0; c < NC; c++) {
		lo.push([1e9, 1e9]); hi.push([-1e9, -1e9]); varies.push(false);
		for (var t = 0; t < T; t++) {
			var v = (mv[c * T + t] || "0,0").split(","), x = Math.round(parseFloat(v[0])), y = Math.round(parseFloat(v[1]));
			if (t === 0) first[c] = [x, y];
			lo[c] = [Math.min(lo[c][0], x), Math.min(lo[c][1], y)]; hi[c] = [Math.max(hi[c][0], x), Math.max(hi[c][1], y)];
			if (x !== first[c][0] || y !== first[c][1]) varies[c] = true;
		}
	}
	function rt(a, b) { return a === b ? "" + a : a + " to " + b; }
	var want = [];
	var A = rows(S["A drift"]), clear = 0;
	for (var t2 = 1; t2 < T; t2++) if (A[t2].how === 1) clear++;
	var LG2 = (S["A largest numbers"] || "0,0,0,0").split(",");
	want.push("The drift: corrected. Clear on " + (2 * clear) + " of the " + (2 * (T - 1)) + " frames after frame 1 over 2 series, the other " + (2 * (T - 1 - clear)) + " took the nearest clear frame's answer. As corrected, each frame at the answer it took, its largest total "
		+ parseFloat(LG2[2]).toFixed(1) + " px and largest step " + parseFloat(LG2[0]).toFixed(1) + " px");
	for (var c2 = 0; c2 < NC; c2++) want.push(varies[c2] ? "x " + rt(lo[c2][0], hi[c2][0]) + ", y " + rt(lo[c2][1], hi[c2][1]) + " px over the frames" : "");
	var C = rows(S["A chan"]), taken = [0, 0, 0, 0];
	for (var c3 = 1; c3 < 3; c3++) for (var t3 = 0; t3 < T; t3++) if (C[c3 * T + t3].how !== 1 && C[c3 * T + t3].from !== t3 + 1) taken[c3]++;
	want.push((2 * T) + "," + (2 * taken[1]) + "," + (2 * T) + "," + (2 * taken[2]) + ",0,0,2");
	same("the tally of the made series written twice: the drift, each channel's whole move over the frames, the frames taken, nothing warned", S["A tally"], want.join("|"));
})();
// The result screen's crop is the crop the series is cropped by: the window's own rule
// (Alignment choice.js) on each channel's moves, channel 4 not aligned
var AC = null;
try { AC = eval(read(dir + "Shared scripts/Alignment choice.js") + "\nAlignmentChoice;"); } catch (eAC) { no("Alignment choice.js does not load: " + eAC); }
function extents(text) {
	var p = (text || "").split("|"), out = [];
	for (var i = 0; i < p.length; i++) out.push(eval(p[i]));
	return out;
}
function screenCrop(ext, marks) {
	var spec = { field: { crop: { base: ext[0], rows: ext.slice(1), series: 1 } }, marks: marks, fixed: [0, 0, 0] };
	var c = AC.cropOf(spec, 0, 0);
	return c.l + "," + c.r + "," + c.t + "," + c.b;
}
if (AC != null) {
	same("the result screen's crop is the series' crop, Align to integer", screenCrop(extents(S["A extents"]), [0, 0, 2]), S["moves integer crop"]);
	same("the result screen's crop is the series' crop, Align to decimal, its 2 px included", screenCrop(extents(S["A extents decimal"]), [0, 0, 2]), S["moves decimal crop"]);
	same("the result screen's crop is the series' crop, Keep drift", screenCrop(extents(S["K extents"]), [0, 0, 2]), S["moves kept crop"]);
	var ex = extents(S["A extents"]), none = AC.cropOf({ field: { crop: { base: ex[0], rows: ex.slice(1), series: 1 } }, marks: [2, 2, 2], fixed: [0, 0, 0] }, 0, 0);
	same("the result screen's crop with no channel aligned: the drift's alone", none.l + "," + none.r + "," + none.t + "," + none.b,
		[Math.ceil(ex[0][0]), Math.ceil(ex[0][1]), Math.ceil(ex[0][2]), Math.ceil(ex[0][3])].join(","));
	var W1 = { field: { crop: { base: [0, 0, 0, 0, 0], rows: [[2.707, 2.707, 1.166, 1.166, 1], [3, 3, 4, 4, 0]], series: 0 } }, marks: [0, 0], fixed: [0, 0] };
	same("a flat image, both aligned, one part of a pixel: whole pixels plus 2", AC.cropWords(AC.cropOf(W1, 0, 0)), "Cropped 5 px left and right, 6 px top and bottom");
	W1.marks = [2, 0];
	same("a flat image, the whole one aligned: rounded up", AC.cropWords(AC.cropOf(W1, 0, 0)), "Cropped 3 px left and right, 4 px top and bottom");
	W1.marks = [0, 2];
	same("a flat image, the decimal one aligned", AC.cropWords(AC.cropOf(W1, 0, 0)), "Cropped 4 px left and right, 3 px top and bottom");
	W1.marks = [0, 0]; W1.fixed = [1, 1];
	same("a flat image, nothing aligned", AC.cropWords(AC.cropOf(W1, 0, 0)), "Not cropped");
	same("a spec without the crop: the largest shifts taken", AC.cropWords(AC.cropOf({ field: {}, marks: [0] }, 3, 2)), "Cropped 3 px left and right, 2 px top and bottom");
	same("a series' words", AC.cropWords({ l: 4, r: 6, t: 7, b: 8, series: true }), "Frame 1. Every frame cropped 4 px left, 6 right, 7 top and 8 bottom");
	same("a series not cropped", AC.cropWords({ l: 0, r: 0, t: 0, b: 0, series: true }), "Frame 1. No frame cropped");
}
// Channel sampling.csv's channels in a series, from every frame's moves
same("a series whose reference only moved by the drift is sampled, frame 1's moves alone would not be", S["sampling series"], "1,1");

// Too small, and the Frames column
same("too small for its moves", S["small"], "Too small for its moves: 100 x 80 px, cropped by 60, 50, 0 and 0 px from the left, right, top and bottom");
same("large enough for its moves", S["not small"], "");
same("no Frames column in a run of no series", S["columns flat"], "");
same("a series' Frames column", S["columns series"], ",6");
same("an image not measured has an empty cell", S["columns none"], ",");
same("the column's name", constant(prog, "SHIFTS_T_COLUMNS"), "var SHIFTS_T_COLUMNS = \",Frames\";");

// A channel left out of the file, the gap closed, as FluoroMAP converts it
same("a channel left out: the drift measured", S["G why"], "");
same("a channel left out: the reference, the one left out not aligned, the next matched, the brightfield not", S["G roles"], "0,2,1,2,");
same("a channel left out: the drift A's, frame for frame", S["G drift"], S["A drift"]);
var gC = (S["G chan"] || "").split(";"), aC = (S["A chan"] || "").split(";");
same("a channel left out: the channel after it matched to A's answers, read at its own plane", gC.slice(2 * T, 3 * T).join(";"), aC.slice(2 * T, 3 * T).join(";"));
same("the reference left out: nothing matched, every other channel not aligned", S["R roles"], "0,2,2,2,");
same("a drift channel the image does not hold is never read", S["G drift gone"], "0");

var made = [fileS, fileG, fileOne, fileFlat, fileMin, fileMs, fileSec, fileNone, fileOdd, fileP1, fileP2, saidFile, drift, driftK, driftD];
for (var m = 0; m < made.length; m++) new java.io.File(made[m])["delete"]();
new java.io.File(details)["delete"]();
new java.io.File(detailsK)["delete"]();
new java.io.File(detailsD)["delete"]();
if (failures.length === 0) print("PASS " + passed + " checks: series taken, the other kinds skipped, frame 1 cut whole, the corrections from the harness, the drift and each frame's channels to the pixel with the nearest clear frame, the drift not corrected, the clear rule, the matches kept, the moves rounded once, the crop, the files and words as written");
else print("FAIL " + failures.length + " of " + (passed + failures.length) + " checks (above)");
java.lang.System.exit(0);
