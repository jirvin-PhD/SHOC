// Copyright (C) 2026 University of Rochester
// Licensed under the GNU General Public License v3.0 or later; see LICENSE.txt.
//
// AN IMAGEJ ZIP READ ONCE, checked. Each program's Bio-Formats reads,
// their scripts built as the program builds them, run on ImageJ ZIPs made in
// the scratch folder, twice: from the ZIP itself through Bio-Formats' ZIP
// reader (zipOnce made to pass the path by),
// and through zipOnce. The two opened images are compared: title, Info, file
// name, folder and OME-XML, dimensions, bit depth, calibration, display
// range, properties, and every plane's label and pixels, for the whole image
// and for the one plane the corrections window opens. Each header read returns
// the same both ways. After each read through zipOnce the TIFF stays held, and
// let go it maps to nothing again. Then the hold: a second read of the same
// ZIP reads the TIFF held, not a new one, and an open after a header read
// opens the same image, a read of another ZIP lets the first go, a ZIP
// rewritten is read again, a read that fails lets it go, a mapping the ZIP
// reader took over or one that was there before is not SHOC's to keep or let
// go, a TIFF is neither held nor kept where it does not fit, as G1 holds it
// (zipHeapBytes), beside the need of the reads to come (zipFits), and
// Image metadata.js reads a ZIP through zipOnce as it does from the ZIP itself.
// Then zipOnce passes by a ZIP of two files, a ZIP of a PNG, a TIFF and a
// missing file. Plain Java, no Fiji launched, in batch mode so an opened image
// is held unseen:
//
//   java -Xmx1g -Djava.awt.headless=true -cp "<Fiji>/jars/*;<Fiji>/plugins/*" org.openjdk.nashorn.tools.Shell "zip once check.js" -- <Plugin folder> <scratch folder>
//   java -Xmx1g -Djava.awt.headless=true -cp "<Fiji>/jars/*;<Fiji>/plugins/*" org.mozilla.javascript.tools.shell.Main "zip once check.js" <Plugin folder> <scratch folder>
//
// Ends with "<engine>: <n> passed, <m> failed".
var args = arguments;
function slash(p) {
	var s = ("" + p).replace(/\\/g, "/");
	return s.charAt(s.length - 1) == "/" ? s : s + "/";
}
var PLUGIN = slash(args[0]), SCRATCH = slash(args[1]);
var engine = (typeof Java !== "undefined" && Java.type) ? "Nashorn" : "Rhino";
var passed = 0, failed = 0;
function ok(what) { passed++; }
function no(what) { failed++; print("  FAIL " + what); }
function readText(p) { return "" + new java.lang.String(java.nio.file.Files.readAllBytes(java.nio.file.Paths.get(p)), "UTF-8"); }
try { Packages.loci.common.DebugTools.setRootLevel("ERROR"); } catch (e0) { }
var SP = Packages.java.lang.System;
var IJ = Packages.ij.IJ;
var WM = Packages.ij.WindowManager;
var Interp = Packages.ij.macro.Interpreter;
var Loc = Packages.loci.common.Location;
try { Interp.setBatchMode(true); } catch (eb) { Interp.batchMode = true; }
new java.io.File(SCRATCH).mkdirs();

// A program's function, as its text
function fnText(src, name) {
	var a = src.indexOf("\nfunction " + name + "(");
	if (a < 0) return null;
	var b = src.indexOf("\n}\n", a);
	return src.substring(a + 1, b + 2);
}

// THE IMAGES: a hyperstack of 3 channels, 4 slices and 2 frames, every plane
// its own values, calibrated and with an Info, saved as ImageJ saves a ZIP;
// the same TIFF under a folder in a ZIP made here; a ZIP of two TIFFs; a ZIP
// of a PNG
function made(title, frames) {
	var imp = IJ.createImage(title, "16-bit black", 48, 40, 12 * frames);
	imp.setDimensions(3, 4, frames);
	imp.setOpenAsHyperStack(true);
	var st = imp.getStack();
	for (var p = 1; p <= 12 * frames; p++) {
		var ip = st.getProcessor(p);
		for (var y = 0; y < 40; y++) {
			for (var x = 0; x < 48; x++) ip.set(x, y, (p * 257 + x * 13 + y * 7) % 4096);
		}
	}
	var cal = imp.getCalibration();
	cal.pixelWidth = 0.25;
	cal.pixelHeight = 0.25;
	cal.pixelDepth = 0.5;
	cal.setUnit("micron");
	cal.frameInterval = 2;
	cal.setTimeUnit("sec");
	imp.setProperty("Info", "Made by the zip once check\nkey = value\n");
	return imp;
}
function zipOf(path, names, files) {
	var zs = new java.util.zip.ZipOutputStream(new java.io.FileOutputStream(path));
	for (var i = 0; i < names.length; i++) {
		zs.putNextEntry(new java.util.zip.ZipEntry(names[i]));
		zs.write(java.nio.file.Files.readAllBytes(java.nio.file.Paths.get(files[i])));
		zs.closeEntry();
	}
	zs.close();
}
var probe = made("zip probe", 2);
var ZIP = SCRATCH + "zip probe.zip";
var TIF = SCRATCH + "zip probe.tif";
var PNG = SCRATCH + "zip probe.png";
new java.io.File(ZIP)["delete"]();
var saved = new Packages.ij.io.FileSaver(probe).saveAsZip(ZIP) && new Packages.ij.io.FileSaver(probe).saveAsTiff(TIF);
var flat = IJ.createImage("zip probe", "8-bit ramp", 48, 40, 1);
saved = saved && new Packages.ij.io.FileSaver(flat).saveAsPng(PNG);
var NESTED = SCRATCH + "nested probe.zip", TWO = SCRATCH + "two probe.zip", PNGZIP = SCRATCH + "png probe.zip";
zipOf(NESTED, ["folder/nested probe.tif"], [TIF]);
zipOf(TWO, ["zip probe.tif", "zip probe 2.tif"], [TIF, TIF]);
zipOf(PNGZIP, ["zip probe.png"], [PNG]);
if (saved) ok("ZIPs made"); else no("the probe images were not saved in " + SCRATCH);

// Where every read script finds its path, series and plane
function setProps(path, z) {
	var keys = ["open", "meta", "shape", "zstep"];
	for (var i = 0; i < keys.length; i++) {
		SP.setProperty("channel.alignment." + keys[i] + ".path", path);
		SP.setProperty("channel.alignment." + keys[i] + ".series", "0");
	}
	SP.setProperty("channel.alignment.open.z", "" + z);
}
function runScript(script) {
	return "" + (function () { return eval(script); })();
}
function letGo(imp) {
	if (imp == null) return;
	try { Interp.removeBatchModeImage(imp); } catch (er) { }
	try { WM.setTempCurrentImage(null); } catch (et) { }
	imp.flush();
}
function sortedProps(imp) {
	var p = imp.getProperties();
	if (p == null) return "";
	var keys = [];
	var it = p.keySet().iterator();
	while (it.hasNext()) keys.push("" + it.next());
	keys.sort();
	var out = "";
	for (var i = 0; i < keys.length; i++) out += keys[i] + "=" + p.get(keys[i]) + "\n";
	return out;
}
// What differs between two opened images, "" when nothing
function differs(a, b) {
	var d = [];
	if ("" + a.getTitle() != "" + b.getTitle()) d.push("title [" + a.getTitle() + "] [" + b.getTitle() + "]");
	if ("" + a.getProperty("Info") != "" + b.getProperty("Info")) d.push("Info");
	if (sortedProps(a) != sortedProps(b)) d.push("properties");
	var fa = a.getOriginalFileInfo(), fb = b.getOriginalFileInfo();
	if (fa == null || fb == null) {
		if (fa != fb) d.push("file info on one alone");
	} else {
		if ("" + fa.fileName != "" + fb.fileName) d.push("file name [" + fa.fileName + "] [" + fb.fileName + "]");
		if ("" + fa.directory != "" + fb.directory) d.push("folder [" + fa.directory + "] [" + fb.directory + "]");
		if ("" + fa.description != "" + fb.description) d.push("OME-XML");
	}
	if (!java.util.Objects.deepEquals(a.getDimensions(), b.getDimensions())) d.push("dimensions");
	if (a.getBitDepth() != b.getBitDepth()) d.push("bit depth");
	if (a.isComposite() != b.isComposite()) d.push("composite");
	else if (a.isComposite() && a.getMode() != b.getMode()) d.push("display mode");
	var ca = a.getCalibration(), cb = b.getCalibration();
	if ("" + ca != "" + cb || ca.pixelDepth != cb.pixelDepth || ca.frameInterval != cb.frameInterval
		|| "" + ca.getTimeUnit() != "" + cb.getTimeUnit() || "" + ca.getZUnit() != "" + cb.getZUnit()
		|| ca.xOrigin != cb.xOrigin || ca.yOrigin != cb.yOrigin || ca.zOrigin != cb.zOrigin) d.push("calibration");
	if (a.getDisplayRangeMin() != b.getDisplayRangeMin() || a.getDisplayRangeMax() != b.getDisplayRangeMax()) d.push("display range");
	var sa = a.getStack(), sb = b.getStack();
	if (sa.getSize() != sb.getSize()) d.push("planes " + sa.getSize() + " and " + sb.getSize());
	else {
		for (var i = 1; i <= sa.getSize(); i++) {
			if ("" + sa.getSliceLabel(i) != "" + sb.getSliceLabel(i)) { d.push("label of plane " + i); break; }
			if (!java.util.Objects.deepEquals(sa.getPixels(i), sb.getPixels(i))) { d.push("pixels of plane " + i); break; }
		}
	}
	return d.join(", ");
}
// After a read through zipOnce: the TIFF held under its name, then let go
function heldThenLetGo(label, name) {
	var h = zipHeld();
	if (h != null && h.name == name && Loc.getMappedFile(name) != null && zipHeldBytes() > 0) ok(label + " TIFF held");
	else no(label + ": the TIFF is not held after the read, " + (h == null ? "no hold noted" : "the hold is " + h.name));
	zipRelease();
	if (Loc.getMappedFile(name) == null && zipHeld() == null && zipHeldBytes() == 0) ok(label + " let go");
	else no(label + ": " + name + " still maps to memory after zipRelease");
}
// An open script run both ways on a path: the two images, compared
function openBoth(label, script, plain, path, z, wantPlanes, name) {
	setProps(path, z);
	var outA = runScript(plain);
	var a = WM.getCurrentImage();
	if (outA != "OK" || a == null) { no(label + ": from the ZIP itself: " + outA); letGo(a); return; }
	WM.setTempCurrentImage(null);
	setProps(path, z);
	var outB = runScript(script);
	var b = WM.getCurrentImage();
	if (outB != "OK" || b == null || b == a) { no(label + ": through zipOnce: " + outB); letGo(a); letGo(b); zipRelease(); return; }
	var d = differs(a, b);
	if (d == "") ok(label); else no(label + ": " + d);
	if (b.getStackSize() == wantPlanes) ok(label + " planes"); else no(label + ": " + b.getStackSize() + " planes, wants " + wantPlanes);
	heldThenLetGo(label, name);
	letGo(a);
	letGo(b);
}
// A header script run both ways: the same answer, and a real one
function readBoth(label, script, plain, path, name) {
	setProps(path, 0);
	var a = runScript(plain);
	setProps(path, 0);
	var b = runScript(script);
	if (a == b && a != "" && a.indexOf("ERROR") < 0) ok(label); else no(label + ": [" + a + "] from the ZIP, [" + b + "] through zipOnce");
	heldThenLetGo(label, name);
}

var PROGRAMS = [
	["Align single image.ijm", ["SeriesList", "SeriesCount", "ChannelMetadata", "SeriesShape", "ZStepMicrons"]],
	["Align many images.ijm", ["SeriesSizes", "ChannelMetadata", "SeriesShape", "ZStepMicrons"]]
];
var PASS_BY = "function zipOnce(p) {\n";
var PLAIN = "function zipOnce(p) {\n  return { id: String(p), zip: '', prev: null };\n";
var sep = "" + java.io.File.separator;
var spellings = [[ZIP, "zip probe.tif"], [NESTED, "folder/nested probe.tif"]];
if (sep == "\\") spellings.push([ZIP.replace(/\//g, "\\"), "zip probe.tif"]);
var SCRIPTS = {};
for (var g = 0; g < PROGRAMS.length; g++) {
	var lab = PROGRAMS[g][0].indexOf("many") >= 0 ? "many" : "single";
	var src = readText(PLUGIN + PROGRAMS[g][0]);
	var zh = fnText(src, "ZipHoldCode"), zc = fnText(src, "ZipOnceCode");
	if (zh == null || zc == null) { no(lab + ": no ZipHoldCode or ZipOnceCode"); continue; }
	eval(zh);
	eval(zc);
	// zipHeld, zipRelease and the rest, here too, to look at the hold a script leaves
	eval(ZipOnceCode());
	var built = function (name) {
		var t = fnText(src, name);
		if (t == null) return null;
		var m = /\n\t([a-z]{2}Code) = ([\s\S]*?);\n\t[a-z]{2}Out = eval\("script", \1\);/.exec(t);
		return m == null ? null : "" + eval(m[2]);
	};
	var reads = ["OpenSeries", "OpenPlane"].concat(PROGRAMS[g][1]);
	for (var r = 0; r < reads.length; r++) {
		var script = built(reads[r]);
		if (script == null || script.indexOf(PASS_BY) < 0) { no(lab + " " + reads[r] + ": its script was not found"); continue; }
		var plain = script.replace(PASS_BY, PLAIN);
		SCRIPTS[lab + " " + reads[r]] = [script, plain];
		for (var w = 0; w < spellings.length; w++) {
			var what = lab + " " + reads[r] + " on " + spellings[w][0];
			try {
				if (reads[r] == "OpenSeries") openBoth(what, script, plain, spellings[w][0], 0, 24, spellings[w][1]);
				else if (reads[r] == "OpenPlane") openBoth(what, script, plain, spellings[w][0], 1, 3, spellings[w][1]);
				else readBoth(what, script, plain, spellings[w][0], spellings[w][1]);
			} catch (ex) { no(what + ": " + ex); zipRelease(); }
		}
	}
}

// zipOnce itself: the ZIP decompressed into memory under its TIFF's name and
// held, and let go; every other file passed by, read from its path
var SRC1 = readText(PLUGIN + "Align single image.ijm");
try {
	eval(fnText(SRC1, "ZipHoldCode"));
	eval(fnText(SRC1, "ZipOnceCode"));
	eval(ZipOnceCode());
	zipRelease();
	var zo = zipOnce(ZIP);
	var held = Loc.getMappedFile("zip probe.tif");
	if (zo.zip == ZIP && zo.id == "zip probe.tif" && !zo.kept && held != null && Number(held.length()) == Number(new java.io.File(TIF).length())) ok("the TIFF decompressed");
	else no("zipOnce on the probe ZIP: id [" + zo.id + "], zip [" + zo.zip + "], held " + held);
	zipDone(zo);
	if (Loc.getMappedFile("zip probe.tif") == held && zipHeldBytes() == Number(new java.io.File(TIF).length())) ok("zipDone keeps it");
	else no("zipDone did not keep the TIFF, " + zipHeldBytes() + " bytes held");
	var z2 = zipOnce(ZIP);
	if (z2.kept && z2.id == "zip probe.tif" && Loc.getMappedFile("zip probe.tif") == held) ok("read again from the TIFF held");
	else no("zipOnce decompressed the ZIP again: kept " + z2.kept);
	zipDone(z2);
	zipRelease();
	zipRelease();
	if (Loc.getMappedFile("zip probe.tif") == null && zipHeld() == null) ok("zipRelease, twice"); else no("zipRelease left the TIFF mapped");
	var by = [TWO, PNGZIP, TIF, SCRATCH + "no such probe.zip"];
	for (var k = 0; k < by.length; k++) {
		var zb = zipOnce(by[k]);
		if (zb.zip == "" && zb.id == by[k]) ok("passed by " + by[k]); else no("zipOnce did not pass by " + by[k] + ": [" + zb.id + "]");
		zipDone(zb);
		if (zipHeld() == null) ok("nothing held after " + by[k]); else no("a hold left after " + by[k]);
	}
} catch (ez) { no("zipOnce: " + ez); }

// THE HOLD, through the programs' own scripts
function run(key, path, z, useplain) {
	setProps(path, z);
	return runScript(SCRIPTS[key][useplain ? 1 : 0]);
}
try {
	zipRelease();
	var SHAPE = "single SeriesShape", OPEN = "single OpenSeries";
	// A header read, then the same again and an open: one TIFF, read three times
	var s0 = run(SHAPE, ZIP, 0, true);
	var s1 = run(SHAPE, ZIP, 0, false);
	var h1 = zipHeld();
	var s2 = run(SHAPE, ZIP, 0, false);
	var h2 = zipHeld();
	if (s1 == s0 && s2 == s0 && h1 != null && h2 != null && h1.handle == h2.handle) ok("a second read of the ZIP reads the TIFF held");
	else no("a second read: [" + s0 + "] [" + s1 + "] [" + s2 + "], held " + (h1 == null ? "nothing" : h1.handle) + " then " + (h2 == null ? "nothing" : h2.handle));
	zipRelease();
	run(OPEN, ZIP, 0, true);
	var pa = WM.getCurrentImage();
	WM.setTempCurrentImage(null);
	run(SHAPE, ZIP, 0, false);
	var h3 = zipHeld();
	var o3 = run(OPEN, ZIP, 0, false);
	var pb = WM.getCurrentImage();
	var h4 = zipHeld();
	if (o3 == "OK" && pa != null && pb != null && pb != pa && differs(pa, pb) == "") ok("an open after a header read opens the same image");
	else no("an open after a header read: " + o3 + (pa != null && pb != null ? ", " + differs(pa, pb) : ""));
	if (h3 != null && h4 != null && h3.handle == h4.handle) ok("the open reads the TIFF held"); else no("the open decompressed the ZIP again");
	letGo(pa);
	letGo(pb);
	// Another ZIP lets the first go
	run(SHAPE, NESTED, 0, false);
	var h5 = zipHeld();
	if (h5 != null && h5.zip == NESTED && Loc.getMappedFile("zip probe.tif") == null && Loc.getMappedFile("folder/nested probe.tif") != null) ok("a read of another ZIP lets the first go");
	else no("after a read of another ZIP: held " + (h5 == null ? "nothing" : h5.zip) + ", the first " + Loc.getMappedFile("zip probe.tif"));
	zipRelease();
	// A ZIP rewritten is read again, not from the TIFF held before
	var STAMP = SCRATCH + "stamp probe.zip";
	new java.io.File(STAMP)["delete"]();
	new Packages.ij.io.FileSaver(made("stamp probe", 2)).saveAsZip(STAMP);
	var t1 = run(SHAPE, STAMP, 0, false);
	new Packages.ij.io.FileSaver(made("stamp probe", 1)).saveAsZip(STAMP);
	var t2 = run(SHAPE, STAMP, 0, false);
	var t3 = run(SHAPE, STAMP, 0, true);
	if (t1 != t2 && t2 == t3 && t2.indexOf("|1|") > 0) ok("a ZIP rewritten is read again"); else no("a ZIP rewritten: [" + t1 + "] then [" + t2 + "], from the ZIP [" + t3 + "]");
	zipRelease();
	// A read that fails lets the TIFF go, the TIFF held or a new one
	run(SHAPE, ZIP, 0, false);
	var zf1 = zipOnce(ZIP);
	zf1.failed = true;
	zipDone(zf1);
	if (zf1.kept && zipHeld() == null && Loc.getMappedFile("zip probe.tif") == null) ok("a read of the TIFF held that fails lets it go"); else no("a failed read of the TIFF held left it held");
	var zf2 = zipOnce(ZIP);
	zf2.failed = true;
	zipDone(zf2);
	if (!zf2.kept && zipHeld() == null && Loc.getMappedFile("zip probe.tif") == null) ok("a read that fails lets its TIFF go"); else no("a failed read left its TIFF held");
	// The ZIP reader taking the name over: the hold is no longer SHOC's, and the next read decompresses afresh
	run(SHAPE, ZIP, 0, false);
	var h6 = zipHeld();
	var p6 = run(SHAPE, ZIP, 0, true);
	var n6 = zipHeldBytes();
	var s6 = run(SHAPE, ZIP, 0, false);
	var h7 = zipHeld();
	if (h6 != null && n6 == 0 && s6 == p6 && h7 != null && h7.handle != h6.handle && Loc.getMappedFile("zip probe.tif") != null) ok("a hold the ZIP reader took over is decompressed afresh");
	else no("after the ZIP reader took the name over: " + n6 + " bytes counted held, then [" + s6 + "], handle " + (h7 == null ? "none" : h7.handle) + " after " + (h6 == null ? "none" : h6.handle));
	zipRelease();
	// A mapping there before is put back, and nothing is kept
	var other = new Packages.loci.common.ByteArrayHandle(3);
	Loc.mapFile("zip probe.tif", other);
	var s8 = run(SHAPE, ZIP, 0, false);
	if (s8 == s0 && Loc.getMappedFile("zip probe.tif") == other && zipHeld() == null) ok("a mapping there before is put back, nothing kept");
	else no("a mapping there before: [" + s8 + "], put back " + (Loc.getMappedFile("zip probe.tif") == other) + ", held " + zipHeld());
	zipRelease();
	if (Loc.getMappedFile("zip probe.tif") == other) ok("zipRelease leaves a mapping not SHOC's"); else no("zipRelease took a mapping not SHOC's");
	Loc.mapFile("zip probe.tif", null);
	// Over the memory left, at the share the programs set at a run's start (ZipNeedIs): not kept
	SP.setProperty("channel.alignment.zip.share", "0.9");
	SP.setProperty("channel.alignment.zip.need", "0");
	var big = new Packages.loci.common.ByteArrayHandle(4);
	Loc.mapFile("guard probe.tif", big);
	zipDone({ id: "guard probe.tif", zip: ZIP, prev: null, n: 1e15, stamp: "", handle: "" + SP.identityHashCode(big), kept: false, failed: false });
	if (Loc.getMappedFile("guard probe.tif") == null && zipHeld() == null) ok("a TIFF over the memory left is not kept"); else no("a TIFF over the memory left was kept");
	Loc.mapFile("guard probe.tif", null);
	// A TIFF that fits alone, beside a need of the reads to come that does not fit, is neither held nor kept
	var rt = Packages.java.lang.Runtime.getRuntime();
	var left = Number(rt.maxMemory()) - (Number(rt.totalMemory()) - Number(rt.freeMemory()));
	SP.setProperty("channel.alignment.zip.share", "0.9");
	SP.setProperty("channel.alignment.zip.need", "" + Math.round(left));
	zipRelease();
	var zn = zipOnce(ZIP);
	if (zn.zip == "" && zn.id == ZIP && zipHeld() == null && Loc.getMappedFile("zip probe.tif") == null) ok("a TIFF is not held where the reads to come do not fit beside it");
	else no("a TIFF was held beside a need that does not fit: id [" + zn.id + "]");
	zipDone(zn);
	SP.setProperty("channel.alignment.zip.need", "0");
	var zk = zipOnce(ZIP);
	var heldZk = Loc.getMappedFile("zip probe.tif");
	SP.setProperty("channel.alignment.zip.need", "" + Math.round(left));
	zipDone(zk);
	if (heldZk != null && zipHeld() == null && Loc.getMappedFile("zip probe.tif") == null) ok("a TIFF read is not kept where the reads to come do not fit beside it");
	else no("a TIFF read was kept beside a need that does not fit, or never read: " + heldZk);
	// A need that fits beside it: held and kept
	SP.setProperty("channel.alignment.zip.need", "" + Math.round(left / 10));
	var zs = zipOnce(ZIP);
	zipDone(zs);
	if (zs.zip == ZIP && zipHeld() != null && zipHeldBytes() == Number(new java.io.File(TIF).length())) ok("a TIFF the reads to come fit beside is held and kept");
	else no("a TIFF the reads to come fit beside was not kept: " + zipHeldBytes() + " bytes held");
	SP.setProperty("channel.alignment.zip.need", "0");
	zipRelease();
	// zipHeapBytes: an array as G1 holds it, HeapArrayBytes' rule (the bytes and a 16-byte header, in whole regions over half a region)
	var g = 0;
	try {
		var bean = Packages.java.lang.management.ManagementFactory.getPlatformMXBean(Packages.java.lang.Class.forName("com.sun.management.HotSpotDiagnosticMXBean"));
		if (String(bean.getVMOption("UseG1GC").getValue()) == "true") g = Number(String(bean.getVMOption("G1HeapRegionSize").getValue()));
	} catch (eg) { g = 0; }
	var sizes = [100, 1048576, 9663676];
	if (g > 0) sizes = sizes.concat([g / 2 - 16, g / 2 - 15, g, 3 * g + 1]);
	var bad = "";
	for (var q = 0; q < sizes.length; q++) {
		var want = sizes[q] + 16;
		if (g > 0 && want > g / 2) want = g * Math.ceil(want / g);
		if (zipHeapBytes(sizes[q]) != want) bad = bad + " " + sizes[q] + ": " + zipHeapBytes(sizes[q]) + " not " + want;
	}
	if (bad == "") ok("zipHeapBytes counts an array as G1 holds it, region " + g); else no("zipHeapBytes, region " + g + ":" + bad);
} catch (eh) { no("the hold: " + eh); zipRelease(); }

// IMAGE METADATA.JS: a ZIP read through zipOnce as from the ZIP itself, the format still the ZIP's
try {
	eval(readText(PLUGIN + "Shared scripts/Image metadata.js"));
	zipRelease();
	var keepOnce = zipOnce;
	zipOnce = undefined;
	var mA = JSON.stringify(ImageMetadata.read(ZIP, 0));
	var nA = zipHeld();
	zipOnce = keepOnce;
	var mB = JSON.stringify(ImageMetadata.read(ZIP, 0));
	var nB = zipHeld();
	if (mA == mB && mA.indexOf("Zip") >= 0) ok("Image metadata.js reads a ZIP through zipOnce as from the ZIP"); else no("Image metadata.js: " + mA + " from the ZIP, " + mB + " through zipOnce");
	if (nA == null && nB != null && nB.zip == ZIP) ok("Image metadata.js leaves the TIFF held"); else no("Image metadata.js: held " + nA + " from the ZIP, " + nB + " through zipOnce");
	zipRelease();
	var mC = JSON.stringify(ImageMetadata.read(TIF, 0));
	if (zipHeld() == null && mC.indexOf("zip probe") >= 0) ok("Image metadata.js reads a TIFF from its path"); else no("Image metadata.js on the TIFF: " + mC);
} catch (em) { no("Image metadata.js: " + em); zipRelease(); }

print(engine + ": " + passed + " passed, " + failed + " failed");
