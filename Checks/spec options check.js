// Copyright (C) 2026 University of Rochester
// Licensed under the GNU General Public License v3.0 or later; see LICENSE.txt.
//
// THE SPEC OPTIONS: the three windows
// FluoroMAP opens from its own settings sheet, each with the options its spec
// gives, built and drawn headless, never shown. verify.sh's options check runs
// it in Nashorn and in Rhino:
//   Program settings  spec.file, keys, patch and lines: FluoroMAP's config read
//                     by its own keys, Save writing it by ConfigPatch's rule,
//                     a refusal writing nothing, the lines under the settings
//   Resampling calculator  spec.channels, names, pixel and pixelNote over a
//                     read: the rows the file's channels, named as given, the
//                     conflicts of channels not shown and of the pixel dropped
//   Offsets windows   spec.beads: the bead calculation a source beside typed,
//                     folder and last, answering source=beads alone
// Without the options each window is SHOC's.
//   java -cp <nashorn+asm;ij> org.openjdk.nashorn.tools.Shell "spec options check.js" -- Nashorn <plugin/> <tmp/>
//   java -cp <rhino;ij> org.mozilla.javascript.tools.shell.Main "spec options check.js" Rhino <plugin/> <tmp/>
var ENGINE = "" + arguments[0], DIR = "" + arguments[1], TMP = "" + arguments[2];
var OUT = TMP + "pictures/";
function readText(p) { return "" + new Packages.java.lang.String(Packages.java.nio.file.Files.readAllBytes(Packages.java.nio.file.Paths.get(p)), "UTF-8"); }
function writeText(p, t) { Packages.java.nio.file.Files.write(Packages.java.nio.file.Paths.get(p), new Packages.java.lang.String(t).getBytes("UTF-8")); }
function exists(p) { return new Packages.java.io.File(p).exists(); }
function mkdir(p) { new Packages.java.io.File(p).mkdirs(); return p; }
mkdir(OUT); mkdir(TMP);
var passed = 0, failed = 0;
function same(name, got, want) {
	var g = "" + got, w = "" + want;
	if (g == w) { passed++; return; }
	failed++;
	print("  FAIL " + name + "\n    got  [" + g + "]\n    want [" + w + "]");
}
function note(s) { }
function json(o) {
	if (o === null || o === undefined) return "null";
	if (typeof o == "string") return "\"" + o + "\"";
	if (typeof o == "number" || typeof o == "boolean") return "" + o;
	if (o instanceof Array) { var a = []; for (var i = 0; i < o.length; i++) a.push(json(o[i])); return "[" + a.join(",") + "]"; }
	var k = [], out = [];
	for (var p in o) k.push(p);
	k.sort();
	for (var j = 0; j < k.length; j++) out.push(k[j] + ":" + json(o[k[j]]));
	return "{" + out.join(",") + "}";
}
function pic(name, answer) { var a = "" + answer; note(name + " -> " + a); same("drawn " + name, a.indexOf("OK") == 0, true); return a; }

// ---------------- Program settings: FluoroMAP's file ----------------
var PS = eval(readText(DIR + "Shared scripts/Program settings.js") + "\nProgramSettings;");
var KEYS = { STRUCTURE_MIN: "StructureScoreCutoff" };
var LINES = { OffsetSearchRange: "The largest shift looked for, each way",
	AlignmentOutlierDistance: "At review, shifts farther than this from the median are outliers" };
var fmDir = mkdir(TMP + "fm/");
var CFG = fmDir + "FluoroMAP Config.txt";
// A config as FluoroMAP keeps it: other keys around, a carriage return, a
// blank line, a duplicate, SHOC's own STRUCTURE_MIN key (not FluoroMAP's)
var OLD = "ChannelCount=4\r\nOffsetSearchRange=60\r\n\r\nSTRUCTURE_MIN=12\nStructureScoreCutoff=8\nShiftCandidateMargin=3.5\nOffsetSearchRange=70\nWorkingDirectory=C:/data/\n";
writeText(CFG, OLD);
var FM = { title: "Alignment settings", file: CFG, keys: KEYS, patch: true, lines: LINES };
same("ps path is spec.file", PS.path(FM), CFG);
same("ps path backslashes made forward", PS.path({ file: "C:\\a\\b\\FluoroMAP Config.txt" }), "C:/a/b/FluoroMAP Config.txt");
same("ps path without file is SHOC's", PS.path({ name: "SHOC image alignment", folder: TMP }), TMP + "SHOC image alignment.txt");
var R = PS.read(CFG, KEYS).values;
note("ps read fm " + json(PS.read(CFG, KEYS)));
same("ps read takes the first OffsetSearchRange", R.OffsetSearchRange, "60");
same("ps read takes the mapped cutoff, not STRUCTURE_MIN", R.STRUCTURE_MIN, "8");
same("ps read margin", R.ShiftCandidateMargin, "3.5");
same("ps read missing flattening is the default", R.BackgroundFlattening, "2");
same("ps read missing outlier is the default", R.AlignmentOutlierDistance, "5");
same("ps read without keys still reads STRUCTURE_MIN", PS.read(CFG).values.STRUCTURE_MIN, "12");
pic("ps-fm-file", PS.picture(FM, OUT + "ps-fm-file.png"));
pic("ps-fm-missing", PS.picture({ title: "Alignment settings", file: fmDir + "none/FluoroMAP Config.txt", keys: KEYS, patch: true, lines: LINES }, OUT + "ps-fm-missing.png"));
pic("ps-fm-refused", PS.picture({ title: "Alignment settings", file: CFG, keys: KEYS, patch: true, lines: LINES, values: { STRUCTURE_MIN: "-1" }, check: true }, OUT + "ps-fm-refused.png"));
same("picture wrote nothing", readText(CFG), OLD);
var V = { OffsetSearchRange: "80", BackgroundFlattening: "1.5", STRUCTURE_MIN: "6", ShiftCandidateMargin: "2", AlignmentOutlierDistance: "4" };
// ConfigPatch's rule, worked by hand: each key's first line replaced where it
// stands, a later one dropped, blank lines and \r dropped, missing keys added
// in the file order (OffsetSearchRange, BackgroundFlattening,
// ShiftCandidateMargin, AlignmentOutlierDistance, STRUCTURE_MIN)
var WANT = "ChannelCount=4\nOffsetSearchRange=80\nSTRUCTURE_MIN=12\nStructureScoreCutoff=6\nShiftCandidateMargin=2\nWorkingDirectory=C:/data/\nBackgroundFlattening=1.5\nAlignmentOutlierDistance=4\n";
same("ps patchText as ConfigPatch", PS.patchText(OLD, V, KEYS), WANT);
same("ps patchText of nothing", PS.patchText("", V, KEYS), "OffsetSearchRange=80\nBackgroundFlattening=1.5\nShiftCandidateMargin=2\nAlignmentOutlierDistance=4\nStructureScoreCutoff=6\n");
same("ps patchText trims a value", PS.patchText("OffsetSearchRange=1\n", { OffsetSearchRange: " 90 ", BackgroundFlattening: "2", STRUCTURE_MIN: "5", ShiftCandidateMargin: "2", AlignmentOutlierDistance: "5" }, KEYS).split("\n")[0], "OffsetSearchRange=90");
same("ps patchText key needs its =", PS.patchText("OffsetSearchRangeX=1\n", V, KEYS).split("\n")[0], "OffsetSearchRangeX=1");
same("ps save patch", PS.save(CFG, V, "", FM), "OK");
same("ps saved text is the patch", readText(CFG), WANT);
var miss = fmDir + "made/FluoroMAP Config.txt";
same("ps save makes a missing file", PS.save(miss, V, "", FM), "OK");
same("ps made file holds the five keys alone", readText(miss), PS.patchText("", V, KEYS));
// SHOC's way with mapped keys (keys without patch)
same("ps fileText with keys", PS.fileText("LastOffsetsFrom=C:/y/\n", V, "SHOC image alignment", KEYS).indexOf("StructureScoreCutoff=6") >= 0, true);
// The built window, pressed: Save writes FluoroMAP's file by the patch rule
writeText(CFG, OLD);
var Tb = PS.build(FM);
same("ps built shows the file's range", Tb.fields.OffsetSearchRange.getText(), "60");
same("ps built shows the mapped cutoff", Tb.fields.STRUCTURE_MIN.getText(), "8");
Tb.fields.OffsetSearchRange.setText("80"); Tb.fields.BackgroundFlattening.setText("1.5"); Tb.fields.STRUCTURE_MIN.setText("6");
Tb.fields.ShiftCandidateMargin.setText("2"); Tb.fields.AlignmentOutlierDistance.setText("4");
note("ps press save " + PS.press(Tb, "save"));
same("ps press save wrote the patch", readText(CFG), WANT);
writeText(CFG, OLD);
var Tr = PS.build(FM);
Tr.fields.STRUCTURE_MIN.setText("abc");
note("ps press refused " + PS.press(Tr, "save"));
same("ps press refused wrote nothing", readText(CFG), OLD);
same("ps no SHOC file made", exists(fmDir + "SHOC image alignment.txt"), false);
// Lines: given where named, SHOC's elsewhere
same("ps lineOf given", PS.lineOf(FM, PS.ITEMS[0]), LINES.OffsetSearchRange);
same("ps lineOf not given", PS.lineOf(FM, PS.ITEMS[1]), PS.ITEMS[1].line);
same("ps lineOf no lines", PS.lineOf({}, PS.ITEMS[0]), PS.ITEMS[0].line);

// ---------------- Sampling calculator: opened filled ----------------
var IMtext = readText(DIR + "Shared scripts/Image metadata.js");
var SC = eval(readText(DIR + "Shared scripts/Sampling calculator.js") + "\nSamplingCalculator;");
var IJ = Packages.ij.IJ;
function makeTif(name, info, nC, pw) {
	var imp = IJ.createImage("t", "16-bit black", 64, 64, nC, 1, 1);
	if (info !== null) imp.setProperty("Info", info);
	var cal = imp.getCalibration();
	cal.pixelWidth = pw; cal.pixelHeight = pw; cal.setUnit("micron");
	IJ.saveAsTiff(imp, TMP + name);
	imp.close();
	return TMP + name;
}
function zen4(mode) {
	return ["Location = C:/data/four.czi",
		"Information|Image|Channel|Name #1 = DAPI", "Information|Image|Channel|Name #2 = EGFP",
		"Information|Image|Channel|Name #3 = mCherry", "Information|Image|Channel|Name #4 = TL DIC",
		"Information|Image|Channel|AcquisitionMode #1 = " + mode, "Information|Image|Channel|AcquisitionMode #2 = " + mode,
		"Information|Image|Channel|AcquisitionMode #3 = " + mode, "Information|Image|Channel|AcquisitionMode #4 = " + mode,
		"Information|Image|Channel|EmissionWavelength #1 = 465", "Information|Image|Channel|EmissionWavelength #2 = 509",
		"Information|Image|Channel|EmissionWavelength #3 = 610",
		"Information|Image|Channel|ExcitationWavelength #1 = 405", "Information|Image|Channel|ExcitationWavelength #2 = 488",
		"Information|Image|Channel|ExcitationWavelength #3 = 561", "Information|Image|Channel|ExcitationWavelength #4 = 405",
		"Information|Image|ObjectiveRef|Id = Objective:1", "Information|Instrument|Objective|Id = Objective:1",
		"Information|Instrument|Objective|LensNA = 1.4",
		"Scaling|Distance|Id #1 = X", "Scaling|Distance|Id #2 = Y", "Scaling|Distance|Value #1 = 1E-07", "Scaling|Distance|Value #2 = 1E-07"].join("\n");
}
var fourc = makeTif("fourc.tif", zen4("LaserScanningConfocalMicroscopy"), 4, 0.1);
var plain = makeTif("plain.tif", null, 3, 0.65);
var hand = { ok: true, file: "C:/data/hand.czi", source: "C:/data/hand.czi", route: "source", seriesCount: 1, series: 0, channels: 4,
	pixel: { value: 0.0645, note: "OME PhysicalSizeX" }, na: { value: 1.3, note: "OME objective NA" }, modality: { value: "Confocal", note: "OME acquisition mode" },
	names: ["DAPI", "EGFP", "Brightfield", "mCherry"], emission: [{ value: 461, note: "e" }, { value: 509, note: "e" }, { value: null, note: "not stated" }, { value: 610, note: "e" }],
	excitation: [{ value: 405, note: "x" }, { value: 488, note: "x" }, { value: null, note: "not stated" }, { value: 561, note: "x" }],
	bright: [{ value: false, light: false, note: "" }, { value: false, light: false, note: "" }, { value: true, light: true, note: "transmitted" }, { value: false, light: false, note: "" }],
	conflicts: ["Channel 2 emission: OME 520 nm, the file 509 nm", "Channel 4 excitation: OME 560 nm, the file 561 nm", "Pixel calibration x: OME 0.0645 um, the file 0.065 um", "Numerical aperture: OME 1.3, the file 1.4"] };
var G = SC.given({ channels: [1, 4], names: ["Nuclei", "Mito"], pixel: 0.108, pixelNote: "From the Experiment settings sheet" }, hand);
note("sc given hand 1,4 " + json(G));
same("sc given rows", G.channels, 2);
same("sc given numbers", json(G.numbers), "[1,4]");
same("sc given names", json(G.names), "[\"Nuclei\",\"Mito\"]");
same("sc given emission picked", G.emission[1].value, 610);
same("sc given excitation picked", G.excitation[1].value, 561);
same("sc given pixel", json(G.pixel), "{note:\"From the Experiment settings sheet\",value:0.108}");
same("sc given conflicts kept", json(G.conflicts), "[\"Channel 4 excitation: OME 560 nm, the file 561 nm\",\"Numerical aperture: OME 1.3, the file 1.4\"]");
same("sc given NA untouched", G.na.value, 1.3);
same("sc given modality untouched", G.modality.value, "Confocal");
same("sc given leaves the read alone", hand.channels + " " + hand.names[0] + " " + hand.conflicts.length, "4 DAPI 4");
var G3 = SC.given({ channels: [3], names: ["Phase"] }, hand);
same("sc given transmitted light stays brightfield under a given name", json(G3.bright[0]), "{light:true,note:\"transmitted\",value:true}");
var G2 = SC.given({ channels: [2, 9] }, hand);
same("sc given past the file is not stated", json(G2.emission[1]) + " " + json(G2.names[1]), "{note:\"not stated\",value:null} null");
same("sc given no options is the read itself", SC.given({ root: DIR }, hand) === hand, true);
var Gp = SC.given({ pixel: 0.2 }, hand);
same("sc given pixel only keeps the channels", Gp.channels + " " + json(Gp.numbers) + " " + json(Gp.names), "4 null [\"DAPI\",\"EGFP\",\"Brightfield\",\"mCherry\"]");
same("sc given pixel only drops the pixel conflict", Gp.conflicts.length, 3);
same("sc given refused read untouched", json(SC.given({ pixel: 1 }, { ok: false, why: "x" })), "{ok:false,why:\"x\"}");
same("sc given eight channels cut to seven", SC.given({ channels: [1, 2, 3, 4, 5, 6, 7, 8] }, hand).channels, 7);
pic("sc-fm-fourc", SC.picture({ root: DIR, read: fourc, series: 0, channels: [1, 3], names: ["Nuclei", "Mito"], pixel: 0.108, pixelNote: "From the Experiment settings sheet" }, OUT + "sc-fm-fourc.png"));
pic("sc-fm-fields", SC.picture({ root: DIR, fields: hand, channels: [2, 4, 3], names: ["Membrane", "Mito", "Phase"], pixel: 0.108, pixelNote: "From the Experiment settings sheet" }, OUT + "sc-fm-fields.png"));
pic("sc-fm-pixel", SC.picture({ root: DIR, read: plain, pixel: 0.2, pixelNote: "From the Experiment settings sheet" }, OUT + "sc-fm-pixel.png"));
pic("sc-fm-names", SC.picture({ root: DIR, read: plain, names: ["Nuclei", "Membrane", "Mito"] }, OUT + "sc-fm-names.png"));
pic("sc-fm-nine", SC.picture({ root: DIR, fields: { ok: true, file: "C:/data/nine.nd2", channels: 9, pixel: { value: 0.2, note: "p" }, na: { value: null, note: "n" }, modality: { value: null, note: "n" }, names: [], emission: [], excitation: [], bright: [], conflicts: [] }, channels: [8, 9] }, OUT + "sc-fm-nine.png"));
// The rows' numbers on the window
var Tc = SC.build({ root: DIR }, null);
SC.fill(Tc, G);
same("sc row numbers from the file", SC.rowNumber(Tc, 0) + "," + SC.rowNumber(Tc, 1) + "," + SC.rowNumber(Tc, 2), "1,4,5");
var Tn = SC.build({ root: DIR }, null);
SC.fill(Tn, hand);
same("sc row numbers without channels", SC.rowNumber(Tn, 0) + "," + SC.rowNumber(Tn, 3), "1,4");

// ---------------- Offsets windows: the bead calculation as a source ----------------
var OW = eval(readText(DIR + "Shared scripts/Offsets plot.js") + "\n" + readText(DIR + "Shared scripts/Offsets windows.js") + "\nOffsetsWindows;");
function src(extra) {
	var s = { title: "Image alignment", note: "", names: ["Channel 1 (DAPI)", "Channel 2 (EGFP)", "Channel 3 (mCherry)"], n: 3, w: 512, h: 512,
		what: "the representative image", reference: 1, details: "SHOC alignment details", file: "Channel offsets.csv", last: null, sub: false, warn: "", scripted: "" };
	for (var k in extra) s[k] = extra[k];
	return s;
}
var last = { from: "C:/data/Beads/", when: "2026-12-14 3:05 PM", names: ["DAPI", "EGFP", "mCherry"], reference: 1, x: [0, 2, -3], y: [0, -1, 4], sx: ["0", "1.84", "-3.1"], sy: ["0", "-0.92", "4.2"] };
pic("ow-beads-none", OW.sourcePicture(src({ beads: {} }), OUT + "ow-beads-none.png", ""));
pic("ow-beads", OW.sourcePicture(src({ beads: {}, last: last }), OUT + "ow-beads.png", "beads"));
pic("ow-beads-words", OW.sourcePicture(src({ beads: { label: "Calculate from beads", note: "Measured on the bead images given in Setup", chosen: "Calculated from the bead images after Continue" } }), OUT + "ow-beads-words.png", "beads"));
pic("ow-beads-typed", OW.sourcePicture(src({ beads: {} }), OUT + "ow-beads-typed.png", "typed"));
function pressed(spec, ways) {
	var T = OW.newState();
	OW.sourcePanel(spec, T);
	for (var i = 0; i < ways.length; i++) OW.way(T, ways[i], null);
	OW.applyPress(T);
	return { answer: T.answer, refused: OW.trim(T.refused), T: T };
}
var P1 = pressed(src({ beads: {} }), ["beads"]);
same("ow beads answers", P1.answer, "button=Continue\nsource=beads");
var P0 = pressed(src({ beads: {} }), []);
same("ow nothing chosen still refused", P0.answer + " | " + P0.refused, "null | Choose where the offsets come from first");
var P2 = pressed(src({ beads: {}, last: last }), ["last", "beads"]);
same("ow last then beads answers beads", P2.answer, "button=Continue\nsource=beads");
same("ow beads empties the table", P2.T.fx[1].getText() + "," + P2.T.fy[2].getText() + "," + P2.T.fx[1].isEnabled(), ",,false");
var P3 = pressed(src({ beads: {}, last: last }), ["beads", "last"]);
same("ow beads then last answers last", P3.answer.split("\n")[1], "source=last");
var P4 = pressed(src({ beads: {} }), ["beads", "typed"]);
same("ow beads then typed asks for values", P4.answer + " | " + P4.refused, "null | Enter x and y for Channel 2 (EGFP)");
same("ow scripted beads", OW.source(src({ beads: {}, scripted: "button=Continue\nsource=beads" })), "button=Continue\nsource=beads");
same("ow default words", json(OW.beadsWords({ beads: {} })), "{chosen:\"The offsets are calculated from the bead images after Continue\",label:\"Calculate from bead images\",note:\"One offset per channel, measured on bead images\"}");
same("ow given words", OW.beadsWords({ beads: { label: "L", note: "N", chosen: "C" } }).label + OW.beadsWords({ beads: { label: "L", note: "N", chosen: "C" } }).chosen, "LC");
// Without beads, "beads" chooses nothing a caller did not offer: the four ways stay three
var Tw = OW.newState();
OW.sourcePanel(src({}), Tw);
var wk = []; for (var k in Tw.ways) wk.push(k); wk.sort();
same("ow no beads key without the option", wk.join(","), "folder,last,typed");
var Tw2 = OW.newState();
OW.sourcePanel(src({ beads: {} }), Tw2);
var wk2 = []; for (var k2 in Tw2.ways) wk2.push(k2); wk2.sort();
same("ow beads key with the option", wk2.join(","), "beads,folder,last,typed");


// ---------------- The caller's answers ----------------
// Every text a built panel shows, joined, for a check that its words are on it
function shown(c) {
	var out = [];
	var walk = function(x) {
		if (x instanceof Packages.javax.swing.JLabel || x instanceof Packages.javax.swing.AbstractButton || x instanceof Packages.javax.swing.text.JTextComponent) {
			var t = "" + x.getText();
			if (t != "") out.push(t.replace(/<[^>]*>/g, " "));
		}
		if (x instanceof Packages.java.awt.Container) { var k = x.getComponents(); for (var i = 0; i < k.length; i++) walk(k[i]); }
	};
	walk(c);
	return out.join(" ").replace(/\s+/g, " ");
}
// Program settings: a blank value reads as absent, Save writes "\n" lines, UTF-8 with no BOM, its folder made
var blank = fmDir + "blank/FluoroMAP Config.txt";
mkdir(fmDir + "blank/");
writeText(blank, "OffsetSearchRange=\nStructureScoreCutoff=7\n");
var Rb = PS.read(blank, KEYS).values;
same("ps a blank value reads as its default", Rb.OffsetSearchRange + "," + Rb.STRUCTURE_MIN, "100,7");
var deep = fmDir + "no folder/yet/FluoroMAP Config.txt";
same("ps patch save makes a missing folder", PS.save(deep, V, "", FM) + "," + exists(deep), "OK,true");
writeText(CFG, OLD);
same("ps patch save over a file with carriage returns", PS.save(CFG, V, "", FM), "OK");
var bytes = Packages.java.nio.file.Files.readAllBytes(Packages.java.nio.file.Paths.get(CFG));
same("ps saved with no BOM", bytes.length > 0 && (bytes[0] & 0xFF) != 0xEF, true);
same("ps saved with no carriage return", readText(CFG).indexOf("\r") < 0 && readText(deep).indexOf("\r") < 0, true);
// The calculator: integerName in About sampling, SHOC's without it
var Wd = SC.words(), Wn = SC.words("Whole-pixel alignment");
same("sc About sampling SHOC's", Wd.about[4], "When actual sampling is larger than the minimum, the image is undersampled. Use Align to integer");
same("sc About sampling with integerName", Wn.about[4], "When actual sampling is larger than the minimum, the image is undersampled. Use Whole-pixel alignment");
same("sc the other lines unchanged", Wn.about.length + "," + (Wn.about.slice(0, 4).join("|") == Wd.about.slice(0, 4).join("|")) + "," + (Wn.about.slice(5).join("|") == Wd.about.slice(5).join("|")), "7,true,true");
var Ti = SC.build({ root: DIR, integerName: "Whole-pixel alignment" }, null);
same("sc the window shows integerName", shown(Ti.root ? Ti.root : Ti.panel).indexOf("Use Whole-pixel alignment") >= 0, true);
pic("sc-fm-integer", SC.picture({ root: DIR, fields: hand, channels: [1, 4], names: ["Nuclei", "Mito"], pixel: 0.108, pixelNote: "From the Experiment settings sheet", integerName: "Whole-pixel alignment" }, OUT + "sc-fm-integer.png"));
// The offsets window: decimalName, folderNote and savedBy, SHOC's without them
same("ow typed refusal SHOC's", OW.typedRefusal("Channel 2", false), "Enter Channel 2's offset in whole pixels, such as 2 or -1. Decimals need Align to decimal");
same("ow typed refusal with decimalName", OW.typedRefusal("Channel 2", false, "Sub-pixel alignment"), "Enter Channel 2's offset in whole pixels, such as 2 or -1. Decimals need Sub-pixel alignment");
same("ow typed refusal with decimals allowed", OW.typedRefusal("Channel 2", true, "Sub-pixel alignment"), "Enter Channel 2's offset as a number, such as 1.25 or -0.5");
var Tt = OW.newState();
OW.sourcePanel(src({ decimalName: "Sub-pixel alignment" }), Tt);
OW.way(Tt, "typed", null);
Tt.fx[1].setText("1.5"); Tt.fy[1].setText("0"); Tt.fx[2].setText("0"); Tt.fy[2].setText("0");
OW.applyPress(Tt);
same("ow the window refuses a decimal in the caller's words", OW.trim(Tt.refused), "Enter Channel 2 (EGFP)'s offset in whole pixels, such as 2 or -1. Decimals need Sub-pixel alignment");
var FN = "A folder saved by a bead calculation, in FluoroMAP or SHOC";
var Tf = OW.newState();
var rootF = OW.sourcePanel(src({ folderNote: FN }), Tf);
same("ow the window shows folderNote", shown(rootF).indexOf(FN) >= 0 && shown(rootF).indexOf("Calculate channel offset from beads") < 0, true);
var Ts = OW.newState();
same("ow SHOC's folder note without folderNote", shown(OW.sourcePanel(src({}), Ts)).indexOf("A folder saved by Calculate channel offset from beads") >= 0, true);
var noCols = mkdir(TMP + "no columns/");
writeText(noCols + "Channel offsets.csv", "Channel,X,Y\n1,0,0\n2,1,0\n");
var Tb2 = OW.newState();
OW.sourcePanel(src({ savedBy: "a bead calculation, in FluoroMAP or SHOC", file: "Channel offsets.csv" }), Tb2);
OW.way(Tb2, "folder", noCols);
same("ow a bad folder refused in the caller's words", OW.trim(Tb2.refused), "Channel offsets.csv has no Shift_X_px column, so it was not saved by a bead calculation, in FluoroMAP or SHOC");
same("ow a bad folder refused in SHOC's words", OW.parse("Channel,X\n1,0\n", "f.csv").why, "f.csv has no Shift_X_px column, so it was not saved by Calculate channel offset from beads");
pic("ow-fm-names", OW.sourcePicture(src({ beads: {}, folderNote: FN, decimalName: "Sub-pixel alignment", savedBy: "a bead calculation, in FluoroMAP or SHOC" }), OUT + "ow-fm-names.png", "folder " + noCols));
// The last way: the caller's spec.last alone, no store read
var Tl = OW.newState();
OW.sourcePanel(src({ last: last }), Tl);
OW.way(Tl, "last", null);
OW.applyPress(Tl);
same("ow last answers the caller's offsets", Tl.answer.split("\n").slice(1, 6).join("|"), "source=last|folder=C:/data/Beads/|reference=1|x=0,2,-3|y=0,-1,4");
var Tn = OW.newState();
OW.sourcePanel(src({ last: null }), Tn);
OW.way(Tn, "last", null);
same("ow no last given, none taken", Tn.src + "|" + OW.trim(Tn.refused), "|No offsets have been calculated yet");

print(ENGINE + ": " + passed + " passed, " + failed + " failed");
