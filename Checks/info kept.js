// Copyright (C) 2026 University of Rochester
// Licensed under the GNU General Public License v3.0 or later; see LICENSE.txt.
//
// THE INFO KEPT, verify.sh's info_kept check. Every
// image SHOC writes keeps the Info it opened with, unchanged, and SHOC's own
// note goes in ImageJ properties, never in the Info. This runs the program's
// own write path, its functions taken from Align many images.ijm by name as
// verify.sh's split_functions takes them (check_between holds Align single
// image.ijm's to the same text): OpenedInfo, MoveChannel, SaveAligned and what
// they call. Through ImageJ's macro interpreter, in this JVM, on ImageJ TIFFs
// it writes in a scratch folder:
//   a made-up Info with the shapes a vendor table has (core keys with a
//   leading space, keys without a value, a line with no " = ", a tab, a
//   trailing space, a carriage return, a micro sign, an empty line and a long
//   value), and no Info
// each moved in Align to integer (1, -1) and in Align to decimal (-0.6), then
//   the aligned TIFF's Info equals its source's, line for line
//   its properties say what was done, and its shifts
//   a spot in the moved channel sits where the shift put it
// The images are opened with ImageJ's opener here, not Bio-Formats as the
// programs open them: OpenedInfo reads an ImageJ TIFF's Info from its header
// either way, which is what this holds to. A Bio-Formats source's Info is what
// Bio-Formats gave, kept as it came, and the harness runs check that.
//
// Run: java -cp <nashorn-core>;<asm jars>;<ij jar> org.openjdk.nashorn.tools.Shell
//   "info kept.js" -- <Plugin folder/> <scratch folder/> [<an Info text file>]
// Not headless: ImageJ's dialogs, which a macro answers without showing, need
// a screen without Fiji. The last line is PASS <n> ... or FAIL <n> ...
// ES5 for Nashorn and Rhino.

var args = arguments;
var dir = "" + args[0];
var tmp = "" + args[1];
var extra = args.length > 2 ? "" + args[2] : "";
var failures = [];
var passed = 0;

function read(p) { return "" + new java.lang.String(java.nio.file.Files.readAllBytes(java.nio.file.Paths.get(p)), "UTF-8"); }
function ok(what) { passed++; }
function no(what) { failures.push(what); print("  FAIL " + what); }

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
// A constant's line, as the program declares it
function constant(text, name) {
	var lines = text.split("\n");
	for (var i = 0; i < lines.length; i++) {
		var t = lines[i].replace(/^\s+/, "");
		if (t.indexOf("var " + name + " = ") === 0) return t;
	}
	throw "Align many images.ijm declares no " + name;
}

// The Info text of a TIFF from its header, or null
function infoOf(p) {
	var f = new java.io.File(p);
	var fi = new Packages.ij.io.TiffDecoder(f.getParent() + java.io.File.separator, f.getName()).getTiffInfo();
	return (fi == null || fi.length < 1 || fi[0].info == null) ? null : "" + fi[0].info;
}

// A two-channel 16-bit ImageJ TIFF with a spot in each channel and this Info
function source(path, info) {
	var w = 96, h = 96;
	var st = new Packages.ij.ImageStack(w, h);
	for (var c = 0; c < 2; c++) {
		var ip = new Packages.ij.process.ShortProcessor(w, h);
		for (var y = 0; y < h; y++) {
			for (var x = 0; x < w; x++) {
				var d2 = (x - 47.3) * (x - 47.3) + (y - 48.6) * (y - 48.6);
				ip.set(x, y, Math.round(100 + 3000 * Math.exp(-d2 / (2 * 2.5 * 2.5))));
			}
		}
		st.addSlice("", ip);
	}
	var imp = new Packages.ij.ImagePlus("source", st);
	imp.setDimensions(2, 1, 1);
	imp = new Packages.ij.CompositeImage(imp, Packages.ij.CompositeImage.COMPOSITE);
	if (info !== null) imp.setProperty("Info", info);
	new Packages.ij.io.FileSaver(imp).saveAsTiff(path);
}

// The spot's centroid in one channel of a TIFF, background 100 taken off
function centroid(imp, ch) {
	var ip = imp.getStack().getProcessor(ch);
	var sx = 0, sy = 0, sw = 0;
	for (var y = 0; y < ip.getHeight(); y++) {
		for (var x = 0; x < ip.getWidth(); x++) {
			var v = Math.max(0, ip.get(x, y) - 100);
			sx += v * x; sy += v * y; sw += v;
		}
	}
	return [sx / sw, sy / sw];
}

var prog = read(dir + "Align many images.ijm");
var NAMES = ["OpenedInfo", "MoveChannel", "MoveOptions", "SaveAligned", "ShiftText", "Fixed", "AlignmentProperty"];
var CONSTS = ["PLUGIN_NAME", "ProgramVersion", "SUBPIXEL_INTERPOLATION", "PROPERTY_ALIGNMENT", "PROPERTY_SHIFT_X",
	"PROPERTY_SHIFT_Y", "PROPERTY_LEFTOVER_X", "PROPERTY_LEFTOVER_Y"];

var made = "Location = C:/nowhere/source.czi\n BitsPerPixel = 14\n DimensionOrder = XYCZT\nInformation|Image|Channel|EmissionWavelength #1 = 509\n"
	+ "Information|Instrument|Objective|LensNA #1 = 1.3\nA key with a value of nothing = \nNo equals sign on this line\n"
	+ "Tabbed\tkey = tab\tinside\nTrailing space = yes \nCarriage = return\r\nPixel size = 0.108 \u00B5m\n\n";
var longValue = "Long = ";
for (var k = 0; k < 20000; k++) longValue += "0123456789";
made += longValue + "\nLast = line";
var infos = [["made-up", made], ["none", null]];
if (extra !== "" && new java.io.File(extra).isFile()) infos.push(["given " + new java.io.File(extra).getName(), read(extra)]);

var cases = [["whole", 1, -1], ["subpixel", 1.4, -0.6]];
var head = [];
for (var i = 0; i < CONSTS.length; i++) head.push(constant(prog, CONSTS[i]));
head.push("var Sampling = \"whole\";", "var ChannelsDetected = 2;", "var MoveX;", "var MoveY;", "var LeftX;", "var LeftY;", "var LeftKnown;");
var funcs = [];
for (var n = 0; n < NAMES.length; n++) funcs.push(fn(prog, NAMES[n]));

for (var s = 0; s < infos.length; s++) {
	var src = tmp + "source " + s + ".tif";
	source(src, infos[s][1]);
	var srcInfo = infoOf(src);
	for (var q = 0; q < cases.length; q++) {
		var mode = cases[q][0], mx = cases[q][1], my = cases[q][2];
		var out = tmp + "aligned " + s + " " + mode + ".tif";
		var cx = Math.ceil(Math.abs(mx)), cy = Math.ceil(Math.abs(my));
		var drive = [
			"Sampling = \"" + mode + "\";",
			"MoveX = newArray(0, " + mx + ");",
			"MoveY = newArray(0, " + my + ");",
			"LeftX = newArray(0, 0.25);",
			"LeftY = newArray(0, -0.125);",
			"LeftKnown = newArray(1, 1);",
			"setBatchMode(true);",
			"open(\"" + src.replace(/\\/g, "/") + "\");",
			"info = OpenedInfo(\"" + src.replace(/\\/g, "/") + "\");",
			"getDimensions(w, h, c, z, t);",
			"Stack.setPosition(2, 1, 1);",
			"MoveChannel(" + mx + ", " + my + ");",
			"Stack.setPosition(1, 1, 1);",
			"makeRectangle(" + cx + ", " + cy + ", w - " + (2 * cx) + ", h - " + (2 * cy) + ");",
			"run(\"Crop\");",
			"run(\"Select None\");",
			"SaveAligned(0, info, \"" + out.replace(/\\/g, "/") + "\");",
			"close(\"*\");"
		];
		var macro = head.join("\n") + "\n" + drive.join("\n") + "\n" + funcs.join("\n\n") + "\n";
		var what = infos[s][0] + ", " + mode;
		var interp = new Packages.ij.macro.Interpreter();
		interp.setIgnoreErrors(true);
		new java.io.File(out)["delete"]();
		interp.run(macro);
		var err = interp.getErrorMessage();
		if (err != null && ("" + err) != "") { no(what + ": the macro stopped: " + err); continue; }
		if (!new java.io.File(out).isFile()) { no(what + ": nothing was written"); continue; }
		// The Info, line for line
		var got = infoOf(out);
		if (srcInfo === null || got === null) {
			if (srcInfo === null && (got === null || got === "")) ok(what + " no Info");
			else no(what + ": the source's Info is " + (srcInfo === null ? "none" : srcInfo.length + " chars") + ", the aligned image's " + (got === null ? "none" : got.length + " chars"));
		} else {
			var a = srcInfo.split("\n"), b = got.split("\n"), first = -1;
			for (var L = 0; L < Math.max(a.length, b.length); L++) {
				if (a[L] !== b[L]) { first = L; break; }
			}
			if (first < 0) ok(what + " Info");
			else no(what + ": the Info differs from its source's at line " + (first + 1) + " of " + a.length + " (" + b.length + " in the aligned image)");
		}
		// The properties, and the spot
		var imp = Packages.ij.IJ.openImage(out);
		if (imp == null) { no(what + ": the aligned image does not open"); continue; }
		var note = "" + imp.getProp("SHOC_alignment");
		var wantNote = (mode == "subpixel") ? "resampled (Bicubic)" : "never resampled";
		if (note.indexOf(wantNote) >= 0) ok(what + " note"); else no(what + ": SHOC_alignment is [" + note + "], not one saying " + wantNote);
		var sxs = "" + imp.getProp("SHOC_shift_x_px"), sys = "" + imp.getProp("SHOC_shift_y_px");
		var wantX = (mode == "subpixel") ? "0.000,1.400" : "0,1", wantY = (mode == "subpixel") ? "0.000,-0.600" : "0,-1";
		if (sxs == wantX && sys == wantY) ok(what + " shifts"); else no(what + ": the shift properties are [" + sxs + "] [" + sys + "], not [" + wantX + "] [" + wantY + "]");
		var lx = "" + imp.getProp("SHOC_leftover_x_px");
		if (lx == "0.000,0.250") ok(what + " leftover"); else no(what + ": SHOC_leftover_x_px is [" + lx + "]");
		if (got !== null && got.indexOf("SHOC") >= 0 && (srcInfo === null || srcInfo.indexOf("SHOC") < 0)) no(what + ": SHOC wrote into the Info");
		var c1 = centroid(imp, 1), c2 = centroid(imp, 2);
		var dx = c2[0] - c1[0], dy = c2[1] - c1[1];
		if (Math.abs(dx - mx) < 0.01 && Math.abs(dy - my) < 0.01) ok(what + " spot");
		else no(what + ": the spot moved " + dx.toFixed(4) + ", " + dy.toFixed(4) + ", not " + mx + ", " + my);
		imp.close();
	}
}
// A z stack: two channels of four slices, calibrated in x, y and z,
// channel 2 moved on every slice as the write path moves it (Stack.setPosition
// per slice, then MoveChannel), cropped, saved. The Info, the channels, the
// slices and the calibration kept, and every slice's spot moved
var zsrc = tmp + "source stack.tif", zout = tmp + "aligned stack.tif";
(function () {
	var w = 96, h = 96, st = new Packages.ij.ImageStack(w, h);
	for (var z = 0; z < 4; z++) {
		for (var c = 0; c < 2; c++) {
			var ip = new Packages.ij.process.ShortProcessor(w, h);
			for (var y = 0; y < h; y++) {
				for (var x = 0; x < w; x++) {
					var d2 = (x - 40.3 - 3 * z) * (x - 40.3 - 3 * z) + (y - 48.6 + 2 * z) * (y - 48.6 + 2 * z);
					ip.set(x, y, Math.round(100 + 3000 * Math.exp(-d2 / (2 * 2.5 * 2.5))));
				}
			}
			st.addSlice("", ip);
		}
	}
	var imp = new Packages.ij.ImagePlus("stack", st);
	imp.setDimensions(2, 4, 1);
	imp.setOpenAsHyperStack(true);
	imp = new Packages.ij.CompositeImage(imp, Packages.ij.CompositeImage.COMPOSITE);
	var cal = imp.getCalibration();
	cal.pixelWidth = 0.1; cal.pixelHeight = 0.1; cal.pixelDepth = 0.5; cal.setUnit("micron");
	imp.setProperty("Info", made);
	new Packages.ij.io.FileSaver(imp).saveAsTiff(zsrc);
})();
var zdrive = [
	"Sampling = \"whole\";",
	"MoveX = newArray(0, 2);",
	"MoveY = newArray(0, -1);",
	"LeftX = newArray(0, 0.25);",
	"LeftY = newArray(0, -0.125);",
	"LeftKnown = newArray(1, 1);",
	"setBatchMode(true);",
	"open(\"" + zsrc.replace(/\\/g, "/") + "\");",
	"info = OpenedInfo(\"" + zsrc.replace(/\\/g, "/") + "\");",
	"getDimensions(w, h, c, z, t);",
	"for (zi = 1; zi <= z; zi++) {",
	"\tStack.setPosition(2, zi, 1);",
	"\tMoveChannel(2, -1);",
	"}",
	"Stack.setPosition(1, 1, 1);",
	"makeRectangle(2, 1, w - 4, h - 2);",
	"run(\"Crop\");",
	"run(\"Select None\");",
	"SaveAligned(0, info, \"" + zout.replace(/\\/g, "/") + "\");",
	"close(\"*\");"
];
new java.io.File(zout)["delete"]();
var zi = new Packages.ij.macro.Interpreter();
zi.setIgnoreErrors(true);
zi.run(head.join("\n") + "\n" + zdrive.join("\n") + "\n" + funcs.join("\n\n") + "\n");
var zerr = zi.getErrorMessage();
if (zerr != null && ("" + zerr) != "") no("z stack: the macro stopped: " + zerr);
else if (!new java.io.File(zout).isFile()) no("z stack: nothing was written");
else {
	var zinfo = infoOf(zout);
	if (zinfo === infoOf(zsrc)) ok("z stack Info"); else no("z stack: the Info differs from its source's");
	var zimp = Packages.ij.IJ.openImage(zout);
	var zc = zimp.getCalibration();
	if (zimp.getNChannels() == 2 && zimp.getNSlices() == 4 && zimp.getNFrames() == 1) ok("z stack dimensions");
	else no("z stack: " + zimp.getNChannels() + " channels, " + zimp.getNSlices() + " slices, " + zimp.getNFrames() + " frames, not 2, 4, 1");
	if (Math.abs(zc.pixelWidth - 0.1) < 1e-9 && Math.abs(zc.pixelDepth - 0.5) < 1e-9 && ("" + zc.getUnit()).match(/^(micron|um|µm)$/)) ok("z stack calibration");
	else no("z stack: the calibration is " + zc.pixelWidth + " x " + zc.pixelDepth + " " + zc.getUnit() + ", not 0.1 x 0.5 micron");
	var zbad = 0;
	for (var zs = 0; zs < 4; zs++) {
		var p1 = centroid(zimp, zs * 2 + 1), p2 = centroid(zimp, zs * 2 + 2);
		if (Math.abs(p2[0] - p1[0] - 2) > 0.01 || Math.abs(p2[1] - p1[1] + 1) > 0.01) zbad++;
	}
	if (zbad === 0) ok("z stack every slice moved"); else no("z stack: " + zbad + " of 4 slices' spots not moved by 2, -1");
	zimp.close();
}
new java.io.File(zsrc)["delete"]();
new java.io.File(zout)["delete"]();

// Which Info OpenedInfo keeps: an ImageJ TIFF's from its header, whatever the
// opener gave, but an .ome.tif's as the opener gave it (Bio-Formats', since
// Micro-Manager writes an ImageJ description beside the OME-XML)
var plain = tmp + "source plain.tif", ome = tmp + "source ome.ome.tif", said = tmp + "opened.txt";
source(plain, "Header = plain");
source(ome, "Header = ome");
new java.io.File(said)["delete"]();
var probe = [
	"setBatchMode(true);",
	"open(\"" + plain.replace(/\\/g, "/") + "\");",
	"setMetadata(\"Info\", \"From the opener\");",
	"a = OpenedInfo(\"" + plain.replace(/\\/g, "/") + "\");",
	"close(\"*\");",
	"open(\"" + ome.replace(/\\/g, "/") + "\");",
	"setMetadata(\"Info\", \"From the opener\");",
	"b = OpenedInfo(\"" + ome.replace(/\\/g, "/") + "\");",
	"close(\"*\");",
	"File.saveString(a + \"\\n|\\n\" + b, \"" + said.replace(/\\/g, "/") + "\");"
];
var pi = new Packages.ij.macro.Interpreter();
pi.setIgnoreErrors(true);
pi.run(probe.join("\n") + "\n" + fn(prog, "OpenedInfo") + "\n");
if (!new java.io.File(said).isFile()) no("OpenedInfo's probe wrote nothing: " + pi.getErrorMessage());
else {
	var parts = read(said).split("\n|\n");
	if (parts[0] == "Header = plain") ok("plain TIFF's Info from its header"); else no("a plain ImageJ TIFF's Info is [" + parts[0] + "], not its header's");
	if (parts[1] == "From the opener") ok(".ome.tif's Info as opened"); else no("an .ome.tif's Info is [" + parts[1] + "], not the one it opened with");
}
new java.io.File(said)["delete"]();

var cleaned = new java.io.File(tmp).listFiles();
for (var z = 0; cleaned != null && z < cleaned.length; z++) {
	if (("" + cleaned[z].getName()).match(/^(source|aligned) .*\.tif$/)) cleaned[z]["delete"]();
}
if (failures.length === 0) print("PASS " + passed + " checks: every aligned TIFF's Info equals its source's line for line, in Align to integer and Align to decimal, its properties say what was done, and its spot moved as told, a z stack keeping its slices and z calibration with every slice moved");
else print("FAIL " + failures.length + " of " + (passed + failures.length) + " checks (above)");
java.lang.System.exit(0);
