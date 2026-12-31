// Copyright (C) 2026 University of Rochester
// Licensed under the GNU General Public License v3.0 or later; see LICENSE.txt.
//
// THE MICROSCOPE TYPES, verify.sh's
// microscopes check: Spinning disk as a third type beside Widefield and
// Confocal, in Image metadata.js and the Resampling calculator. Evaluated
// after Image metadata.js and Sampling calculator.js, as the programs
// evaluate them:
//   the types and their sampling rules, set in one place: Spinning disk takes
//     widefield's emission / (4 x NA), and the rules in words for the record
//   the verdict on each type, what it needs when a type or its wavelength is
//     missing, and a type it does not know
//   real ImageJ TIFFs ImageJ writes here, through the reader's Info route: a
//     CZI whose channels are all SpinningDiskConfocal reads Spinning disk; one
//     with a laser scanning channel beside it, slit-scan or swept-field reads
//     Confocal; WideField reads Widefield, and so does a light sheet, SPIM
//    , but Confocal with a laser scanning channel beside it. An ND2 whose plane blocks' Modality
//     names a spinning disk (as Nikon CSU files state it) reads Spinning disk, and a widefield one Widefield
//   the details: Microscope Spinning disk and Wavelength_Used Emission, with
//     its value; Confocal still Excitation
//   the calculator built, never shown: three buttons, the reader's types in
//     its order, none chosen until one is, each choice showing the one
//     wavelength field its rule takes, the verdict following, and a file's
//     Spinning disk picking its button
//   BRIGHTFIELD: the reader's rule against the programs' own, taken
//     from ChannelMetadata's text in both programs, on names, illuminations
//     and contrast methods; the brightfield rule, the wavelength of its
//     light / (4 x NA) on every microscope; the details' Channel_Type, the
//     file's types or the run's; the calculator's Type beside each name,
//     read from a file, following a typed name, and kept once chosen; and
//     its picture drawn
//
// Run from the Plugin folder, not headless (the calculator is built):
//   java -cp <nashorn-core>;<asm jars>;<ij jar> org.openjdk.nashorn.tools.Shell
//     "Checks/microscope check.js" -- Nashorn <Plugin folder/> <scratch folder/>
//   java -cp <rhino jar>;<ij jar> org.mozilla.javascript.tools.shell.Main
//     "Checks/microscope check.js" Rhino <Plugin folder/> <scratch folder/>
// The last line is "<engine>: <n> passed, <m> failed". ES5 for both engines.

var ENGINE = "" + arguments[0];
var DIR = "" + arguments[1];
var TMP = "" + arguments[2];
function readText(p) {
	return "" + new Packages.java.lang.String(Packages.java.nio.file.Files.readAllBytes(
		Packages.java.nio.file.Paths.get(p)), "UTF-8");
}
eval(readText(DIR + "Shared scripts/Image metadata.js") + "\n" + readText(DIR + "Shared scripts/Sampling calculator.js"));
var IJ = Packages.ij.IJ;
var IM = ImageMetadata, SC = SamplingCalculator;
var passed = 0, failed = 0;
function ok(name, cond) { if (cond) passed++; else { failed++; print("  FAIL " + name); } }
function near(a, b) { return a !== null && Math.abs(a - b) < 1e-9; }

// ---- the types and their rules ----
ok("three types, in order", IM.MICROSCOPES.join("|") == "Widefield|Confocal|Spinning disk");
var R = IM.samplingRule("Spinning disk");
ok("Spinning disk takes widefield's rule, emission / (4 x NA)", R !== null && R.wave == "emission" && R.factor == 4);
R = IM.samplingRule("Widefield");
ok("Widefield: emission / (4 x NA)", R !== null && R.wave == "emission" && R.factor == 4);
R = IM.samplingRule({ value: "Confocal" });
ok("Confocal: excitation / (8 x NA), from a {value} field too", R !== null && R.wave == "excitation" && R.factor == 8);
ok("a type it does not know, or none, has no rule", IM.samplingRule("Light sheet") === null && IM.samplingRule(null) === null
	&& IM.samplingRule("") === null && IM.samplingRule("confocal") === null);
ok("the rules in words, each rule once, brightfield's after them", IM.ruleWords() == "emission / (4 x NA) for widefield and spinning disk, excitation / (8 x NA) for confocal"
	+ ", and the wavelength of a brightfield channel's light / (4 x NA)");

// ---- the verdict ----
var V = IM.verdict(0.1, 1.4, "Spinning disk", [520, 600]);
ok("Spinning disk: minimum sampling from the emission", V.length == 2 && near(V[0].needed, 520 / (4 * 1.4) / 1000) && near(V[1].needed, 600 / (4 * 1.4) / 1000));
ok("Spinning disk: undersampled and adequate, said with the emission", V[0].verdict == "Undersampled, whole-pixel recommended" && V[1].verdict == "Adequate sampling, sub-pixel allowed"
	&& V[0].why.indexOf("from emission 520 nm at numerical aperture 1.4") > 0);
V = IM.verdict(0.04, 1.4, "Confocal", [488]);
ok("Confocal unchanged: excitation / (8 x NA)", near(V[0].needed, 488 / (8 * 1.4) / 1000) && V[0].verdict == "Adequate sampling, sub-pixel allowed"
	&& V[0].why.indexOf("from excitation 488 nm") > 0);
V = IM.verdict(0.1, 1.4, "Widefield", 520);
ok("Widefield unchanged, one number for the wavelengths", near(V[0].needed, 520 / (4 * 1.4) / 1000) && V[0].verdict == "Undersampled, whole-pixel recommended");
V = IM.verdict(0.1, 1.4, "Spinning disk", [null]);
ok("Spinning disk with no emission needs the emission", V[0].verdict == "Not stated" && V[0].why == "Needs the emission" && V[0].needed === null);
V = IM.verdict(0.1, 1.4, null, [520]);
ok("no microscope needs the microscope", V[0].verdict == "Not stated" && V[0].why == "Needs the microscope");
V = IM.verdict(null, null, "Light sheet", []);
ok("a type it does not know is none, and its wavelength any", V[0].why == "Needs the pixel calibration, the numerical aperture, the microscope and a wavelength");

// ---- real TIFFs, through the Info route ----
function makeTif(name, info, nC, pw) {
	var imp = IJ.createImage("t", "16-bit black", 64, 64, nC, 1, 1);
	if (info !== null) imp.setProperty("Info", info);
	var cal = imp.getCalibration();
	cal.pixelWidth = pw;
	cal.pixelHeight = pw;
	cal.setUnit("micron");
	IJ.saveAsTiff(imp, TMP + name);
	imp.close();
	return TMP + name;
}
// A ZEN Info, two channels, its acquisition modes as given
function zen(m1, m2) {
	return ["Location = C:/data/two.czi",
		"Information|Image|Channel|Name #1 = DAPI", "Information|Image|Channel|Name #2 = EGFP",
		"Information|Image|Channel|AcquisitionMode #1 = " + m1, "Information|Image|Channel|AcquisitionMode #2 = " + m2,
		"Information|Image|Channel|EmissionWavelength #1 = 465", "Information|Image|Channel|EmissionWavelength #2 = 509",
		"Information|Image|Channel|ExcitationWavelength #1 = 405", "Information|Image|Channel|ExcitationWavelength #2 = 488",
		"Information|Image|ObjectiveRef|Id = Objective:1", "Information|Instrument|Objective|Id = Objective:1",
		"Information|Instrument|Objective|LensNA = 1.4",
		"Scaling|Distance|Id #1 = X", "Scaling|Distance|Id #2 = Y", "Scaling|Distance|Value #1 = 1E-07", "Scaling|Distance|Value #2 = 1E-07"].join("\n");
}
// An NIS-Elements Info, two plane blocks, their Modality as given (a
// CSU file's, cut to what the rules read)
function nis(mod) {
	return ["Location = C:/data/two.nd2", "dCalibration = 0.108815272060141", "dObjectiveNA = 1.42",
		"TextInfoItem_5 = Metadata:", "Dimensions: Z(40) x L(2)", "Number of Picture Planes: 2",
		"Plane #1:", " Name: DAPI", " Component Count: 1", " Modality: " + mod, "  LUN-F, MultiLaser(LUN-F):", "     Line:1; ExW:405; Power: 10.0; On",
		"Plane #2:", " Name: GFP", " Component Count: 1", " Modality: " + mod, "  LUN-F, MultiLaser(LUN-F):", "     Line:2; ExW:488; Power: 25.0; On",
		"Z Stack Loop: 40"].join("\n");
}
var cases = [
	["sd.tif", zen("SpinningDiskConfocal", "SpinningDiskConfocal"), 0.1, "Spinning disk", "both channels SpinningDiskConfocal"],
	["mix.tif", zen("LaserScanningConfocalMicroscopy", "SpinningDiskConfocal"), 0.1, "Confocal", "a laser scanning channel beside a spinning disk one"],
	["slit.tif", zen("SlitScanConfocal", "SlitScanConfocal"), 0.1, "Confocal", "slit-scan"],
	["swept.tif", zen("SweptFieldConfocal", "SweptFieldConfocal"), 0.1, "Confocal", "swept-field"],
	["lsm.tif", zen("LaserScanningConfocalMicroscopy", "LaserScanningConfocalMicroscopy"), 0.1, "Confocal", "laser scanning"],
	["wf.tif", zen("WideField", "WideField"), 0.1, "Widefield", "widefield"],
	["spim.tif", zen("SPIM", "SPIM"), 0.1, "Widefield", "a light sheet, SPIM"],
	["spimlsm.tif", zen("SPIM", "LaserScanningConfocalMicroscopy"), 0.1, "Confocal", "a laser scanning channel beside a light sheet one"],
	["csu.tif", nis("Widefield Fluorescence, Spinning Disk Confocal"), 0.108815272060141, "Spinning disk", "an ND2 plane Modality naming a spinning disk"],
	["nwf.tif", nis("Widefield Fluorescence"), 0.108815272060141, "Widefield", "an ND2 widefield plane Modality"]
];
var paths = {};
for (var i = 0; i < cases.length; i++) {
	var c = cases[i];
	paths[c[0]] = makeTif(c[0], c[1], 2, c[2]);
	var M = IM.read(paths[c[0]], 0);
	ok("read, " + c[4] + ": " + c[3], M.ok && M.route == "info" && M.modality.value == c[3]);
	if (M.modality.value != c[3]) print("    read " + M.modality.value + ", " + M.modality.note + (M.ok ? "" : ", " + M.why));
}
var Msd = IM.read(paths["sd.tif"], 0);
ok("the note says why it is a spinning disk", Msd.modality.note.indexOf("the mode key names a spinning disk") > 0);
var Mcsu = IM.read(paths["csu.tif"], 0);
ok("an ND2 states no emission, so the spinning disk's verdict needs it", Mcsu.emission.length == 2 && Mcsu.emission[0].value === null
	&& Mcsu.excitation[0].value == 405);

// ---- the details ----
// A row's fields, quotes read as the programs read them (Align single and many
// images' fields()): a verdict holds a comma, so it is quoted
function fieldsOf(line) {
	var o = [], cur = "", q = false;
	for (var i = 0; i < line.length; i++) {
		var c = line.charAt(i);
		if (q) { if (c == '"') { if (i + 1 < line.length && line.charAt(i + 1) == '"') { cur += '"'; i++; } else q = false; } else cur += c; }
		else if (c == '"') q = true;
		else if (c == ",") { o.push(cur); cur = ""; }
		else cur += c;
	}
	o.push(cur);
	return o;
}
function rowsOf(csvText) {
	var L = ("" + csvText).split("\n");
	var head = fieldsOf(L[0]), out = [];
	for (var r = 1; r < L.length; r++) {
		if (L[r] == "") continue;
		var f = fieldsOf(L[r]), o = {};
		for (var k = 0; k < head.length && k < f.length; k++) o[head[k]] = f[k];
		out.push(o);
	}
	return out;
}
var D = rowsOf(IM.detailsRows(paths["sd.tif"], 0));
ok("details: Microscope Spinning disk, Wavelength_Used Emission and its value", D.length == 2 && D[0].Microscope == "Spinning disk"
	&& D[0].Wavelength_Used == "Emission" && D[0].Wavelength_Used_nm == "465" && D[1].Wavelength_Used_nm == "509"
	&& D[0].Minimum_Sampling_um == IM.fmt(465 / (4 * 1.4) / 1000, 4) && D[0].Verdict == "Undersampled, whole-pixel recommended");
D = rowsOf(IM.detailsRows(paths["csu.tif"], 0));
ok("details: an ND2 spinning disk, Emission not stated", D.length == 2 && D[0].Microscope == "Spinning disk" && D[0].Wavelength_Used == "Emission"
	&& D[0].Wavelength_Used_nm == IM.NOT_STATED && D[0].Verdict == "Not stated");
D = rowsOf(IM.detailsRows(paths["lsm.tif"], 0));
ok("details: Confocal still Excitation", D.length == 2 && D[0].Microscope == "Confocal" && D[0].Wavelength_Used == "Excitation" && D[0].Wavelength_Used_nm == "405");
D = rowsOf(IM.detailsRows(paths["spim.tif"], 0));
ok("details: a light sheet by widefield's rule, from its emission", D.length == 2 && D[0].Microscope == "Widefield" && D[0].Wavelength_Used == "Emission"
	&& D[0].Wavelength_Used_nm == "465" && D[0].Minimum_Sampling_um == IM.fmt(465 / (4 * 1.4) / 1000, 4));

// ---- the calculator, built, never shown ----
var W = SC.words();
ok("the calculator's buttons are the reader's types, in its order", W.microscopes.join("|") == IM.MICROSCOPES.join("|"));
var T = SC.build({ root: DIR });
var PICKED = SC.PICKED;
function chosen(name) { return (T.modeButtons[name].getBackground().getRGB() & 0xFFFFFF) == PICKED; }
function shown(r) { return (T.rows[r].em.isVisible() ? "em" : "") + (T.rows[r].ex.isVisible() ? "ex" : "") + (T.rows[r].none.isVisible() ? "none" : ""); }
ok("three buttons, none chosen until one is", T.modeButtons["Spinning disk"] !== undefined && !chosen("Widefield") && !chosen("Confocal")
	&& !chosen("Spinning disk") && T.mode === null && shown(0) == "none" && ("" + T.waveHead.getText()) == W.wavelength);
SC.setMode(T, "Spinning disk");
ok("Spinning disk chosen: Emission (nm), its button alone picked", chosen("Spinning disk") && !chosen("Widefield") && !chosen("Confocal")
	&& shown(0) == "em" && ("" + T.waveHead.getText()) == W.emission);
SC.setMode(T, "Confocal");
ok("Confocal chosen: Excitation (nm)", chosen("Confocal") && !chosen("Spinning disk") && shown(0) == "ex" && ("" + T.waveHead.getText()) == W.excitation);
SC.setMode(T, "Widefield");
ok("Widefield chosen: Emission (nm)", chosen("Widefield") && shown(0) == "em");
SC.setMode(T, "Light sheet");
ok("a type it does not know chooses none", T.mode === null && !chosen("Widefield") && shown(0) == "none");
T.px.setText("0.1");
T.na.setText("1.4");
T.rows[0].em.setText("520");
T.rows[0].ex.setText("400");
SC.setMode(T, "Spinning disk");
SC.refresh(T);
ok("the verdict follows: Spinning disk from the emission", ("" + T.vrows[0].need.getText()) == SC.fmt(520 / (4 * 1.4) / 1000, 3)
	&& ("" + T.vrows[0].verdict.getText()).indexOf("Undersampled, whole-pixel recommended") >= 0);
// A verdict drawn on one line: its label no taller than one line of the verdict's bold
var oneLine = function(vl) {
	var l = new Packages.javax.swing.JLabel("Xg");
	l.setFont(SC.face(Packages.java.awt.Font.BOLD, 13));
	return vl.getPreferredSize().height < 1.5 * l.getPreferredSize().height;
};
ok("the undersampled verdict on one line in its column", oneLine(T.vrows[0].verdict));
SC.setMode(T, "Confocal");
SC.refresh(T);
ok("and from the excitation with Confocal", ("" + T.vrows[0].need.getText()) == SC.fmt(400 / (8 * 1.4) / 1000, 3));
SC.setMode(T, null);
SC.refresh(T);
ok("with none, the verdict needs the microscope", ("" + T.vrows[0].verdict.getText()).indexOf("needs the microscope") >= 0);
var T2 = SC.build({ root: DIR });
SC.fill(T2, IM.read(paths["sd.tif"], 0));
ok("a file's Spinning disk picks its button and shows its emission", T2.mode == "Spinning disk"
	&& (T2.modeButtons["Spinning disk"].getBackground().getRGB() & 0xFFFFFF) == PICKED && T2.rows[0].em.isVisible()
	&& ("" + T2.rows[0].em.getText()) == "465");
var T3 = SC.build({ root: DIR });
SC.fill(T3, IM.read(paths["spim.tif"], 0));
ok("a file's light sheet picks Widefield and shows its emission", T3.mode == "Widefield"
	&& (T3.modeButtons["Widefield"].getBackground().getRGB() & 0xFFFFFF) == PICKED && T3.rows[0].em.isVisible()
	&& ("" + T3.rows[0].em.getText()) == "465");
var S = ("" + SC.scripted(paths["sd.tif"], 0, { root: DIR })).split("\n");
var sMic = "", sV = "";
for (var q = 0; q < S.length; q++) {
	if (S[q].indexOf(W.microscope + "=") == 0) sMic = S[q];
	if (S[q].indexOf("Verdict 1=") == 0) sV = S[q];
}
ok("scripted: the microscope and a verdict from the emission", sMic.indexOf(W.microscope + "=Spinning disk|") == 0
	&& sV.indexOf("Verdict 1=Undersampled, whole-pixel recommended|" + SC.fmt(465 / (4 * 1.4) / 1000, 4) + "|") == 0);
ok("the About lines hold the spinning disk's and the light sheet's rule", W.about.join("\n").indexOf("Spinning disk and light sheet: emission") >= 0);

// ---- brightfield ----
// The programs' rule, as ChannelMetadata builds it: its lines from the name
// to the type, out of the IJM string, run as a function
function programRule(file) {
	var L = readText(DIR + file).split("\n");
	var at = -1, to = -1;
	for (var i = 0; i < L.length; i++) {
		if (L[i].indexOf("function ChannelMetadata(") == 0) at = i;
		if (at >= 0 && at != i && L[i].indexOf("var name = (nm == null)") >= 0 && to < 0) to = i;
		if (to >= 0 && L[i].indexOf("parts.push(") >= 0) { at = to; to = i; break; }
	}
	var body = [];
	for (var k = at; k < to; k++) {
		var t = L[k];
		var a = t.indexOf("\""), b = t.lastIndexOf("\\n\"");
		if (a < 0 || b <= a) return null;
		body.push(t.substring(a + 1, b).replace(/\\\\/g, "\\"));
	}
	return { text: body.join("\n"), f: eval("(function (nm, il, cm) {\n" + body.join("\n") + "\nreturn bf;\n})") };
}
var PM = programRule("Align many images.ijm"), PS = programRule("Align single image.ijm");
ok("the programs' rule read from both, one text", PM !== null && PS !== null && PM.text == PS.text && PM.text.indexOf("transmitted") > 0);
var NAMES = [null, "", "BF", "bf", "DIC", "DIC N2", "Brightfield", "TL Brightfield", "bright field", "Bright Field", "Trans", "Trans-PMT",
	"TransPMT", "T PMT", "TD1", "ESID", "transmitted light", "Transmission", "DAPI", "AF488", "GFP", "Bfp", "EBFP2", "dichroic", "Phase",
	"Ph3", "BF|x", "x\tbf", "brightfield2", "CH2-T"];
var ILS = [null, "Transmitted", "Epifluorescence", "Oblique", "Other"];
var CMS = [null, "Brightfield", "DIC", "Phase", "Fluorescence", "PolarizedLight", "Darkfield"];
var same = 0, differ = [];
for (var n1 = 0; n1 < NAMES.length; n1++) for (var i1 = 0; i1 < ILS.length; i1++) for (var c1 = 0; c1 < CMS.length; c1++) {
	var want = PM === null ? null : PM.f(NAMES[n1], ILS[i1], CMS[c1]);
	var got = IM.brightOf([NAMES[n1]], ILS[i1], CMS[c1]);
	var gotName = IM.brightName(NAMES[n1]);
	if (want === got.value && (ILS[i1] !== null || CMS[c1] !== null || want === gotName)) same++;
	else if (differ.length < 5) differ.push(NAMES[n1] + "|" + ILS[i1] + "|" + CMS[c1] + ": programs " + want + ", reader " + got.value);
}
ok("the reader's brightfield is the programs', on " + (NAMES.length * ILS.length * CMS.length) + " names, illuminations and contrast methods", differ.length == 0);
for (var dd = 0; dd < differ.length; dd++) print("    " + differ[dd]);
var B1 = IM.brightOf(["GFP", null], "Transmitted", null), B2 = IM.brightOf([null, "BF"], null, null), B3 = IM.brightOf(["DAPI"], null, "Fluorescence");
ok("a type says why: its light path apart from its name", B1.value === true && B1.light === true && B1.note == "Brightfield: OME illumination Transmitted"
	&& B2.value === true && B2.light === false && B2.note == "Brightfield: its name, BF" && B3.value === false && B3.note.indexOf("Fluorescence") == 0);
V = IM.verdict(0.05, 1.4, "Confocal", [488, 488], [false, true]);
ok("Confocal brightfield: the laser line / (4 x NA), the confocal's 8 for fluorescence", near(V[0].needed, 488 / (8 * 1.4) / 1000)
	&& near(V[1].needed, 488 / (4 * 1.4) / 1000) && V[0].verdict == "Undersampled, whole-pixel recommended" && V[1].verdict == "Adequate sampling, sub-pixel allowed" && V[1].bright === true && V[0].bright === false);
ok("said as brightfield light", V[1].why.indexOf("from brightfield light of 488 nm at numerical aperture 1.4") > 0 && V[0].why.indexOf("from excitation 488 nm") > 0);
V = IM.verdict(0.08, 1.4, "Widefield", [520, 400], [false, { value: true }]);
ok("Widefield brightfield: its light / (4 x NA), a {value} type too", near(V[0].needed, 520 / (4 * 1.4) / 1000) && V[0].verdict == "Adequate sampling, sub-pixel allowed"
	&& near(V[1].needed, 400 / (4 * 1.4) / 1000) && V[1].verdict == "Undersampled, whole-pixel recommended");
V = IM.verdict(0.1, 1.4, "Spinning disk", [null], [true]);
ok("brightfield with no wavelength needs the wavelength of its light", V[0].verdict == "Not stated" && V[0].why == "Needs the wavelength of its light");
V = IM.verdict(0.1, 1.4, null, [400], [true]);
ok("brightfield with no microscope needs the microscope", V[0].verdict == "Not stated" && V[0].why == "Needs the microscope");
V = IM.verdict(0.05, 1.4, "Confocal", [488, 488]);
ok("with no types, every channel fluorescence", V[1].bright === false && near(V[1].needed, 488 / (8 * 1.4) / 1000));
// A confocal CZI's Info, a channel named TL DIC beside EGFP
function zenNamed(n1, n2, mode) {
	return ["Location = C:/data/tl.czi",
		"Information|Image|Channel|Name #1 = " + n1, "Information|Image|Channel|Name #2 = " + n2,
		"Information|Image|Channel|AcquisitionMode #1 = " + mode, "Information|Image|Channel|AcquisitionMode #2 = " + mode,
		"Information|Image|Channel|EmissionWavelength #1 = 509", "Information|Image|Channel|EmissionWavelength #2 = 488",
		"Information|Image|Channel|ExcitationWavelength #1 = 488", "Information|Image|Channel|ExcitationWavelength #2 = 488",
		"Information|Image|ObjectiveRef|Id = Objective:1", "Information|Instrument|Objective|Id = Objective:1",
		"Information|Instrument|Objective|LensNA = 1.4",
		"Scaling|Distance|Id #1 = X", "Scaling|Distance|Id #2 = Y", "Scaling|Distance|Value #1 = 5E-08", "Scaling|Distance|Value #2 = 5E-08"].join("\n");
}
var pbf = makeTif("tl.tif", zenNamed("EGFP", "TL DIC", "LaserScanningConfocalMicroscopy"), 2, 0.05);
var Mbf = IM.read(pbf, 0);
ok("read: TL DIC is brightfield by its name, EGFP fluorescence", Mbf.ok && Mbf.bright.length == 2 && Mbf.bright[0].value === false
	&& Mbf.bright[1].value === true && Mbf.bright[1].light === false && Mbf.bright[1].note == "Brightfield: its name, TL DIC" && Mbf.modality.value == "Confocal");
D = rowsOf(IM.detailsRows(pbf, 0));
ok("details: Channel_Type from the file, brightfield's rule on its row", D.length == 2 && D[0].Channel_Type == "Fluorescence" && D[1].Channel_Type == "Brightfield"
	&& D[0].Minimum_Sampling_um == IM.fmt(488 / (8 * 1.4) / 1000, 4) && D[1].Minimum_Sampling_um == IM.fmt(488 / (4 * 1.4) / 1000, 4)
	&& D[0].Verdict == "Undersampled, whole-pixel recommended" && D[1].Verdict == "Adequate sampling, sub-pixel allowed" && D[1].Wavelength_Used == "Excitation");
D = rowsOf(IM.detailsRows(pbf, 0, ","));
ok("details: the run's types in place of the file's, none brightfield", D[1].Channel_Type == "Fluorescence" && D[1].Minimum_Sampling_um == IM.fmt(488 / (8 * 1.4) / 1000, 4));
D = rowsOf(IM.detailsRows(pbf, 0, ",1,"));
ok("details: the run's types, channel 1 brightfield", D[0].Channel_Type == "Brightfield" && D[1].Channel_Type == "Fluorescence"
	&& D[0].Minimum_Sampling_um == IM.fmt(488 / (4 * 1.4) / 1000, 4));
var csvHead = ("" + IM.detailsRows(pbf, 0)).split("\n")[0];
ok("details: Channel_Type after Channel_Name", csvHead.indexOf("Channel,Channel_Name,Channel_Type,Pixel_Calibration_um,") == 0);
// The calculator: the Type beside each name
ok("the calculator's types are the channel screen's words", W.types.join("|") == "Fluorescence|Brightfield" && W.heads.join("|") == "Channel|Name|Type");
var T3 = SC.build({ root: DIR });
function typeOf(TT, r) { return TT.rows[r].type.getSelectedIndex() == 1 ? "B" : "F"; }
ok("built: every row fluorescence, Type shown for the rows counted", typeOf(T3, 0) == "F" && typeOf(T3, 6) == "F" && T3.rows[0].type.isVisible() && !T3.rows[1].type.isVisible());
SC.setCount(T3, 3, false);
SC.setMode(T3, "Confocal");
T3.px.setText("0.05");
T3.na.setText("1.4");
for (var r3 = 0; r3 < 3; r3++) T3.rows[r3].ex.setText("488");
T3.rows[1].name.setText("BF");
ok("a name typed that says brightfield makes the row Brightfield", typeOf(T3, 1) == "B" && typeOf(T3, 0) == "F" && T3.rows[1].type.isVisible());
ok("and its verdict brightfield's, the others the confocal's", ("" + T3.vrows[1].need.getText()) == SC.fmt(488 / (4 * 1.4) / 1000, 3)
	&& ("" + T3.vrows[0].need.getText()) == SC.fmt(488 / (8 * 1.4) / 1000, 3) && ("" + T3.vrows[1].verdict.getText()).indexOf("Adequate sampling, sub-pixel allowed") >= 0);
ok("the adequate verdict on one line in its column", oneLine(T3.vrows[1].verdict));
T3.rows[1].name.setText("GFP");
ok("a name that no longer says it makes the row Fluorescence again", typeOf(T3, 1) == "F" && ("" + T3.vrows[1].need.getText()) == SC.fmt(488 / (8 * 1.4) / 1000, 3));
T3.rows[2].type.setSelectedIndex(1);
ok("the operator's choice: Brightfield, its verdict following", typeOf(T3, 2) == "B" && T3.handType[2] === true
	&& ("" + T3.vrows[2].need.getText()) == SC.fmt(488 / (4 * 1.4) / 1000, 3));
T3.rows[2].name.setText("DAPI");
ok("the operator's choice stays as the name changes", typeOf(T3, 2) == "B");
T3.rows[0].type.setSelectedIndex(0);
T3.rows[0].name.setText("Trans");
ok("Fluorescence chosen stays too, whatever the name", typeOf(T3, 0) == "F");
SC.setMode(T3, "Widefield");
for (var r4 = 0; r4 < 3; r4++) T3.rows[r4].em.setText("");
SC.refresh(T3);
ok("Widefield, brightfield with no emission: needs the wavelength of its light", ("" + T3.vrows[2].verdict.getText()).indexOf("needs the wavelength of its light") >= 0
	&& ("" + T3.vrows[1].verdict.getText()).indexOf("needs the emission") >= 0);
var T4 = SC.build({ root: DIR });
T4.rows[1].type.setSelectedIndex(1);
SC.fill(T4, IM.read(pbf, 0));
ok("a read sets each row's type from the file, a choice made before it undone", typeOf(T4, 0) == "F" && typeOf(T4, 1) == "B" && T4.handType[1] !== true
	&& ("" + T4.rows[1].type.getToolTipText()) == "Brightfield: its name, TL DIC");
ok("and the verdict follows the file's types", ("" + T4.vrows[0].need.getText()) == SC.fmt(488 / (8 * 1.4) / 1000, 3)
	&& ("" + T4.vrows[1].need.getText()) == SC.fmt(488 / (4 * 1.4) / 1000, 3));
T4.rows[1].name.setText("Phase contrast");
ok("an edited name is read again: Phase by name alone is not brightfield, as in the programs", typeOf(T4, 1) == "F");
SC.fill(T4, { ok: true, file: "x.czi", source: "x.czi", route: "source", channels: 2, names: ["GFP", "ESID"], pixel: { value: 0.05, note: "n" },
	na: { value: 1.4, note: "n" }, modality: { value: "Confocal", note: "n" }, emission: [{ value: null, note: "" }, { value: null, note: "" }],
	excitation: [{ value: 488, note: "" }, { value: 488, note: "" }], conflicts: [],
	bright: [{ value: false, light: false, note: "Fluorescence: nothing in the file says brightfield" }, { value: true, light: true, note: "Brightfield: OME illumination Transmitted" }] });
ok("a light path read keeps the row Brightfield whatever its name", typeOf(T4, 1) == "B" && ("" + T4.rows[1].type.getToolTipText()) == "Brightfield: OME illumination Transmitted");
T4.rows[1].name.setText("T PMT");
ok("and an edited name does not undo it", typeOf(T4, 1) == "B");
var S2 = ("" + SC.scripted(pbf, 0, { root: DIR })).split("\n");
var sT2 = "", sV2 = "";
for (var q2 = 0; q2 < S2.length; q2++) {
	if (S2[q2].indexOf("Type 2=") == 0) sT2 = S2[q2];
	if (S2[q2].indexOf("Verdict 2=") == 0) sV2 = S2[q2];
}
ok("scripted: each channel's type and a verdict by it", sT2 == "Type 2=Brightfield|Brightfield: its name, TL DIC"
	&& sV2.indexOf("Verdict 2=Adequate sampling, sub-pixel allowed|" + SC.fmt(488 / (4 * 1.4) / 1000, 4) + "|") == 0);
ok("the About lines hold brightfield's rule", W.about.join("\n").indexOf("Brightfield: the wavelength of its light") >= 0);
var png = TMP + "brightfield calculator.png";
ok("the calculator drawn with a brightfield row", "" + SC.picture({ root: DIR, read: pbf }, png) == "OK" && new Packages.java.io.File(png).isFile());

print(ENGINE + ": " + passed + " passed, " + failed + " failed");
