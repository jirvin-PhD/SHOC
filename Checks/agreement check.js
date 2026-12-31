// Copyright (C) 2026 University of Rochester
// Licensed under the GNU General Public License v3.0 or later; see LICENSE.txt.
//
// THE ACQUISITION CHECK, verify.sh's agreement check: FluoroMAP's,
// ported to SHOC's Image agreement.js. Evaluated after
// Options sheet.js and Image metadata.js, as the program evaluates them, on
// constructed records (no image is read):
//   the sheet's checkText and an unticked row's answer
//   the comparison: 1% on numbers, the nearest nm, names and cubes exactly,
//     every channel compared, a file stating none never a disagreement and a
//     disagreement winning over it, what the representative does not state
//     not compared, 0 a value for gain and offset
//   the representative's words and each row's sentence, no semicolon
//   a record line written and read back
//   judge on a folder: the rows, the counts (unread, another channel count),
//     the members and View files, a key not ticked not compared, the
//     representative never judged
//   decide: an image out when any row naming it is Exclude, its reasons those
//     rows, kept and listed otherwise, a row with no answer Exclude
//   the Image exclusion window built, never shown: its section, every row on
//     Exclude, Keep and Exclude one of two, the total counting an image once
//     and following each press, the answer, View's table and marked cells, a
//     View closed with its window, CLOSED, a scripted answer untouched
//   real ImageJ TIFFs ImageJ writes here, through Image metadata.js: record and
//     offer from a ZEN Info, a calibration that disagrees with it (stated two
//     ways, so not stated and named), no Info, a missing file; readChunk in
//     two chunks; judge on them, and with the representative read from its
//     path; Keep in any case; the light source wavelength shown
//
// Run from the Plugin folder, not headless (the windows are built):
//   java -cp <nashorn-core>;<asm jars>;<ij jar> org.openjdk.nashorn.tools.Shell
//     "Checks/agreement check.js" -- Nashorn <Plugin folder/> <scratch folder/>
//   java -cp <rhino jar>;<ij jar> org.mozilla.javascript.tools.shell.Main
//     "Checks/agreement check.js" Rhino <Plugin folder/> <scratch folder/>
// The last line is "<engine>: <n> passed, <m> failed". ES5 for both engines.

var ENGINE = "" + arguments[0];
var DIR = "" + arguments[1];
var TMP = "" + arguments[2];
function readText(p) {
	return "" + new Packages.java.lang.String(Packages.java.nio.file.Files.readAllBytes(
		Packages.java.nio.file.Paths.get(p)), "UTF-8");
}
eval(readText(DIR + "Shared scripts/Options sheet.js") + "\n" + readText(DIR + "Shared scripts/Image metadata.js") + "\n"
	+ readText(DIR + "Shared scripts/Image agreement.js"));
var awt = Packages.java.awt, sw = Packages.javax.swing;
var A = ImageAgreement, O = OptionsSheet;
var passed = 0, failed = 0;
function ok(name, cond) { if (cond) passed++; else { failed++; print("  FAIL " + name); } }
function bgOf(b) { return b.getBackground().getRGB() & 0xFFFFFF; }
function find(c, cls) {
	var out = [];
	var walk = function(k) {
		if (k instanceof cls) out.push(k);
		if (k instanceof awt.Container) { var ks = k.getComponents(); for (var i = 0; i < ks.length; i++) walk(ks[i]); }
	};
	walk(c);
	return out;
}
var DOT = A.DOT, UM = A.UM;

// ---- the sheet's checkText -------------------------------------------------
var S = O.build({ title: "Acquisition check", note: "",
	rows: [{ key: "", kind: "section", head: "Channel settings" },
		{ key: "cube", kind: "check", head: "Filter cube", value: true, checkText: "Compare", texts: ["Ch1 38 HE eGFP", "Ch1 38 HE eGFP"] },
		{ key: "exposure", kind: "check", head: "Exposure", value: false, checkText: "Compare", texts: ["Ch1 150 ms", "Ch1 150 ms"] }],
	buttons: [{ label: "Continue", check: false }, "Cancel"] });
var boxes = find(S.frame.getContentPane(), sw.JCheckBox);
ok("a check row says Compare", boxes.length == 2 && ("" + boxes[0].getText()) == "Compare");
boxes[0].doClick();
var sa = O.answer(S.M, "Continue");
ok("an unticked row answers 0, a ticked one 1", sa.indexOf("cube=0") >= 0 && sa.indexOf("exposure=0") >= 0);
boxes[1].doClick();
ok("ticking a row unticked to start", O.answer(S.M, "Continue").indexOf("exposure=1") >= 0);
S.frame.dispose();

// ---- the comparison ----------------------------------------------------------
function rec(over) {
	var r = A.blank();
	r.Error = ""; r.Route = "source"; r.Channels = "2";
	r.Name = ["AF647", "DAPI"]; r.Excitation = ["653", "353"]; r.Emission = ["668", "465"]; r.LightWavelength = ["", ""];
	r.Cube = ["38 HE eGFP", "49 DAPI"];
	r.Exposure = ["150", "300"]; r.Light = ["0.9", "0.85"]; r.Gain = ["", ""]; r.Offset = ["", ""]; r.Pinhole = ["", ""];
	r.Objective = "EC Plan-Neofluar 40x/1.30 Oil M27"; r.PixelX = "0.08625"; r.PixelY = "0.08625";
	for (var k in over) r[k] = over[k];
	return r;
}
var R = rec({});
ok("an exposure within 1% agrees", A.compare(R, rec({ Exposure: ["151.4", "300"] }), "exposure").state == 1);
ok("one 1.5% off differs, on its channel", A.compare(R, rec({ Exposure: ["152.3", "300"] }), "exposure").state == 0
	&& A.compare(R, rec({ Exposure: ["152.3", "300"] }), "exposure").diff.join(",") == "0");
ok("an image stating none is counted as none", A.compare(R, rec({ Light: ["", ""] }), "light").state == -1);
ok("differs wins over none", A.compare(R, rec({ Light: ["", "0.9"] }), "light").state == 0);
ok("a wavelength agrees to the nearest nm", A.compare(R, rec({ Excitation: ["653.4", "353"] }), "identity").state == 1
	&& A.compare(R, rec({ Excitation: ["654", "353"] }), "identity").state == 0);
ok("identity is every channel", A.compare(R, rec({ Name: ["AF647", "Hoechst"] }), "identity").diff.join(",") == "1");
ok("a name is compared exactly", A.compare(R, rec({ Name: ["AF647", "dapi"] }), "identity").state == 0);
ok("a light source wavelength stands in identity", A.compare(rec({ LightWavelength: ["640", ""] }), rec({ LightWavelength: ["561", ""] }), "identity").state == 0);
ok("a cube is compared exactly, per channel", A.compare(R, rec({ Cube: ["38 HE eGFP", "90 HE DAPI / GFP / Cy3 / Cy5"] }), "cube").diff.join(",") == "1"
	&& A.compare(R, rec({}), "cube").state == 1 && A.compare(R, rec({ Cube: ["38 HE eGFP", "49 dapi"] }), "cube").state == 0);
ok("an image stating no cube is not a disagreement", A.compare(R, rec({ Cube: ["", ""] }), "cube").state == -1);
ok("the objective is compared exactly", A.compare(R, rec({ Objective: "Plan-Apochromat 63x/1.40 Oil DIC M27" }), "objective").state == 0
	&& A.compare(R, rec({ Objective: "" }), "objective").state == -1);
ok("a pixel size within 1% agrees, Y too", A.compare(R, rec({ PixelX: "0.0865" }), "pixel").state == 1
	&& A.compare(R, rec({ PixelY: "0.1725" }), "pixel").state == 0);
ok("gain and offset: 0 is a value, the offset alone differs", A.compare(rec({ Gain: ["0", "0"], Offset: ["0", "0"] }), rec({ Gain: ["0", "0"], Offset: ["0", "0"] }), "gain").state == 1
	&& A.compare(rec({ Gain: ["10", "10"], Offset: ["0", "0"] }), rec({ Gain: ["10", "10"], Offset: ["0", "2"] }), "gain").diff.join(",") == "1");
ok("what the representative does not state is not compared", A.compare(rec({ Light: ["", ""] }), rec({ Light: ["0.5", "0.5"] }), "light").state == 2
	&& A.compare(rec({ PixelX: "", PixelY: "" }), rec({}), "pixel").state == 2);
ok("the representative's words", A.stated(R, "exposure") == "Ch1 150 ms" + DOT + "Ch2 300 ms"
	&& A.stated(R, "identity") == "Ch1 AF647, 653 / 668 nm" + DOT + "Ch2 DAPI, 353 / 465 nm"
	&& A.stated(R, "cube") == "Ch1 38 HE eGFP" + DOT + "Ch2 49 DAPI" && A.stated(R, "pixel") == "0.08625 " + UM + " per pixel"
	&& A.stated(R, "gain") == "" && A.stated(rec({ Gain: ["10", ""], Offset: ["0", ""] }), "gain") == "Ch1 gain 10, offset 0");
ok("offered only what the representative states", A.stated(rec({ Cube: ["", ""] }), "cube") == "" && A.stated(rec({ Objective: "" }), "objective") == "");
ok("a sentence names the channel and both values, no semicolon",
	A.sentence(R, "light", [rec({ Light: ["0.9", "0.9"] })], [[1]]) == "Ch2 at 0.9, not 0.85");
ok("several values, several channels", A.sentence(R, "light", [rec({ Light: ["0.9", "0.9"] }), rec({ Light: ["0.9", "0.95"] })], [[1], [1]])
	== "Ch2 at 0.9 or 0.95, not 0.85"
	&& A.sentence(R, "exposure", [rec({ Exposure: ["100", "200"] })], [[0, 1]]) == "Ch1 and Ch2 differ");
ok("a cube's sentence", A.sentence(R, "cube", [rec({ Cube: ["38 HE eGFP", "90 HE"] })], [[1]])
	== "Ch2 is 90 HE, not 49 DAPI");
ok("an objective's sentence", A.sentence(R, "objective", [rec({ Objective: "X 63x" })], [[]])
	== "Taken with X 63x, not EC Plan-Neofluar 40x/1.30 Oil M27");
ok("a pixel size's sentence", A.sentence(R, "pixel", [rec({ PixelX: "0.1", PixelY: "0.1" })], [[]])
	== "0.1 " + UM + " per pixel, not 0.08625 " + UM + " per pixel");

// ---- a record line -------------------------------------------------------------
var L = rec({ Cube: [A.clean("a|b"), "49 DAPI"], Objective: A.clean("Obj\twith a tab") });
L.Index = "7";
var back = A.fromLine(A.toLine(L));
ok("a record line comes back, a bar and a tab cleaned", back.Index == "7" && back.Cube.join("|") == "a/b|49 DAPI"
	&& back.Objective == "Obj with a tab" && back.Exposure.join("|") == "150|300" && back.Gain.join("|") == "|");
ok("a line short of its channels is padded", A.fromLine("3\t\tsource\t3\tA|B").Name.join("|") == "A|B|");

// ---- judge on a folder -----------------------------------------------------------
// 0 the representative, 1 the same, 2 another objective, 3 another cube on
// Ch2, 4 both, 5 no cube stated, 6 three channels, 7 unread, 8 another
// exposure, 9 another pixel size
var imgs = [rec({}), rec({}), rec({ Objective: "Plan-Apochromat 63x/1.40 Oil DIC M27" }), rec({ Cube: ["38 HE eGFP", "90 HE"] }),
	rec({ Cube: ["38 HE eGFP", "90 HE"], Objective: "Plan-Apochromat 63x/1.40 Oil DIC M27" }), rec({ Cube: ["", ""] }),
	rec({ Channels: "3", Name: ["AF647", "DAPI", "GFP"], Excitation: ["653", "353", "488"], Emission: ["668", "465", "509"],
		LightWavelength: ["", "", ""], Cube: ["", "", ""], Exposure: ["", "", ""], Light: ["", "", ""], Gain: ["", "", ""],
		Offset: ["", "", ""], Pinhole: ["", "", ""], Objective: "other" }),
	rec({ Error: "unreadable", Channels: "0" }), rec({ Exposure: ["200", "300"] }), rec({ PixelX: "0.1", PixelY: "0.1" })];
imgs[1].Conflicts = "Channel 1 light level: OME says 0.9, the file's key says 0.8";
var listText = "", recText = "";
for (var i = 0; i < imgs.length; i++) {
	imgs[i].Index = "" + i;
	listText += i + "\tC:/x/img" + i + ".tif\t0\timg" + i + ".tif\n";
	recText += A.toLine(imgs[i]) + "\n";
}
A.writeText(TMP + "list.txt", listText);
A.writeText(TMP + "recs.txt", recText);
var J = ("" + A.judge(TMP + "list.txt", TMP + "recs.txt", 0, "", "identity,cube,objective,pixel", TMP + "members.txt", TMP + "view.txt", TMP + "rows.txt")).split("\n");
ok("judge: 7 compared, 1 unread, 1 another channel count, 1 stating a setting two ways", J[0] == "OK|7|1|1|1");
ok("judge: a row each for the cube, the objective and the pixel size, in that order", J.length == 4
	&& J[1].indexOf("cube\tFilter cube\tCh2 is 90 HE, not 49 DAPI\t2") == 0
	&& J[2].indexOf("objective\tObjective\t") == 0 && J[2].split("\t")[3] == "2" && J[3].indexOf("pixel\tPixel calibration\t") == 0 && J[3].split("\t")[3] == "1");
var mem = A.readText(TMP + "members.txt");
ok("judge: the members, the channel that differs named", mem == "cube\t3\tCh2\ncube\t4\tCh2\nobjective\t2\t\nobjective\t4\t\npixel\t9\t\n");
ok("judge: the representative, an image stating no cube and an unticked exposure never named", mem.indexOf("\t0\t") < 0 && mem.indexOf("\t5\t") < 0 && mem.indexOf("\t8\t") < 0);
var vw = A.readText(TMP + "view.txt");
ok("judge: View's columns, the representative's values, the differing cell marked", vw.indexOf("cube\tH\tCh1\tCh2\ncube\tR\t38 HE eGFP\t49 DAPI\n") == 0
	&& vw.indexOf("cube\tI\t3\timg3.tif\ts:38 HE eGFP\td:90 HE\n") > 0 && vw.indexOf("pixel\tI\t9\timg9.tif\td:0.1 " + UM + " per pixel") > 0);
J = ("" + A.judge(TMP + "list.txt", TMP + "recs.txt", 0, "", "exposure", TMP + "m2.txt", TMP + "v2.txt", TMP + "r2.txt")).split("\n");
ok("judge: exposure ticked names image 8 alone", J.length == 2 && J[1].indexOf("exposure\tExposure\tCh1 at 200 ms, not 150 ms\t1") == 0);
J = ("" + A.judge(TMP + "list.txt", TMP + "recs.txt", 3, "", "cube", TMP + "m3.txt", TMP + "v3.txt", TMP + "r3.txt")).split("\n");
ok("judge: against image 3 the others' cube differs, never image 3's own", J.length == 2 && J[1].split("\t")[3] == "5"
	&& A.readText(TMP + "m3.txt").indexOf("cube\t3\t") < 0 && A.readText(TMP + "m3.txt").indexOf("cube\t4\t") < 0);
J = ("" + A.judge(TMP + "list.txt", TMP + "recs.txt", 1, "", "identity,cube,objective,pixel", TMP + "m4.txt", TMP + "v4.txt", TMP + "r4.txt")).split("\n");
ok("judge: the same answer from another image of the same acquisition", J.length == 4 && J[0] == "OK|7|1|1|0");
var none = ("" + A.judge(TMP + "list.txt", TMP + "recs.txt", 0, "", "identity", TMP + "m5.txt", TMP + "v5.txt", TMP + "r5.txt")).split("\n");
ok("judge: nothing differs, no row and empty files", none.length == 1 && none[0] == "OK|7|1|1|1" && A.readText(TMP + "m5.txt") == "" && A.readText(TMP + "r5.txt") == "");
A.writeText(TMP + "recsbad.txt", A.toLine(rec({ Index: "0", Error: "the file is gone", Channels: "0" })) + "\n");
ok("judge: an unreadable representative answers ERROR", ("" + A.judge(TMP + "list.txt", TMP + "recsbad.txt", 0, "", "cube", TMP + "m6.txt", TMP + "v6.txt", TMP + "r6.txt")).indexOf("ERROR|the file is gone") == 0);

// ---- decide -----------------------------------------------------------------------
var D = "" + A.decide(TMP + "members.txt", "cube=keep\nobjective=exclude\npixel=exclude\nbutton=Continue", TMP + "fate.txt");
ok("decide: one kept, three out", D == "OK|3|1");
ok("decide: an excluded image's reasons are its excluding rows, a kept one's every row", A.readText(TMP + "fate.txt")
	== "3\t0\tFilter cube (Ch2)\n4\t1\tObjective\n2\t1\tObjective\n9\t1\tPixel calibration\n");
D = "" + A.decide(TMP + "members.txt", "button=Continue", TMP + "fate2.txt");
ok("decide: a row with no answer is Exclude, and reasons join with and", D == "OK|4|0"
	&& A.readText(TMP + "fate2.txt").indexOf("4\t1\tFilter cube (Ch2) and Objective\n") >= 0);
ok("decide: every row kept, nothing out", ("" + A.decide(TMP + "members.txt", "cube=keep\nobjective=keep\npixel=keep\nbutton=Continue", TMP + "fate3.txt")) == "OK|0|4");

// ---- the Image exclusion window -------------------------------------------------------
function spec(sc) {
	return { title: "Image exclusion", note: "7 images were compared with the representative image, img0.tif.",
		rowsFile: TMP + "rows.txt", rowsHead: "Metadata disagreement", rowsNote: "Acquired differently from the representative image",
		of: 7, members: TMP + "members.txt", view: TMP + "view.txt", scripted: sc };
}
var T = A.build(spec(""));
var heads = find(T.frame.getContentPane(), sw.JLabel);
var headTexts = [];
for (var h = 0; h < heads.length; h++) headTexts.push("" + heads[h].getText());
ok("the window: its section and rows from judge's files", headTexts.join("|").indexOf("Metadata disagreement") >= 0 && T.rows.length == 3
	&& T.rows[0].key == "cube" && T.rows[2].key == "pixel");
ok("every row opens on Exclude", T.choice.join(",") == "1,1,1" && bgOf(T.pairs[0][1]) == A.PICKED && bgOf(T.pairs[0][0]) == O.GREY);
ok("the total counts an image once across rows: 2, 3, 4, 9", A.excludedCount(T) == 4 && ("" + T.total.getText()) == "4 images will be excluded");
T.pairs[0][0].doClick();
ok("Keep on a row: one of two, and the total follows", T.choice[0] == 0 && bgOf(T.pairs[0][0]) == A.PICKED && bgOf(T.pairs[0][1]) == O.GREY
	&& ("" + T.total.getText()) == "3 images will be excluded");
T.pairs[1][0].doClick();
ok("one image left", ("" + T.total.getText()) == "1 image will be excluded");
T.pairs[2][0].doClick();
ok("Keep on every row: none", ("" + T.total.getText()) == "No images will be excluded");
T.pairs[2][1].doClick();
ok("Exclude again", T.choice[2] == 1 && ("" + T.total.getText()) == "1 image will be excluded");
ok("the answer, a line per row", A.answer(T) == "cube=keep\nobjective=keep\npixel=exclude\nbutton=Continue");
var held = A.viewBuild(T, 0).frame;
T.viewFrames.push(held);
A.closeViews(T);
ok("a View still open closes with the window", T.viewFrames.length == 0 && !held.isDisplayable());
var V = A.viewBuild(T, 0);
ok("View: the row's images, a column per channel", V.model.getRowCount() == 2 && V.model.getColumnCount() == 3
	&& ("" + V.model.getValueAt(0, 0)) == "img3.tif" && ("" + V.model.getValueAt(0, 2)) == "90 HE");
ok("View: the differing cell marked, the agreeing one not", V.marks[0][2] === true && V.marks[0][1] === false);
var vt = find(V.frame.getContentPane(), sw.JLabel);
var vtx = [];
for (var q = 0; q < vt.length; q++) vtx.push("" + vt[q].getText());
ok("View: the row and its count in the title bar, no heading, and the representative's values",
	("" + V.frame.getTitle()) == "Filter cube, 2 images" && vtx.join("|").indexOf("Filter cube") < 0
	&& vtx.join("|").indexOf("The representative image: Ch1 38 HE eGFP" + DOT + "Ch2 49 DAPI") >= 0);
V.frame.dispose();
var V2 = A.viewBuild(T, 1);
ok("View of a whole-image row: one column", V2.model.getColumnCount() == 2 && V2.marks[0][1] === true);
V2.frame.dispose();
O.finish(T, "CLOSED");
ok("closing answers CLOSED, and a press after it changes nothing", ("" + T.answer) == "CLOSED" && (T.pairs[1][1].doClick(), T.choice[1] == 0));
T.frame.dispose();
ok("a scripted answer comes back untouched", ("" + A.review(spec("cube=keep\nbutton=Continue"))) == "cube=keep\nbutton=Continue");
var E = A.build({ title: "Image exclusion", note: "", rowsFile: TMP + "absent.txt", rowsHead: "Metadata disagreement", rowsNote: "",
	of: 3, members: TMP + "absent.txt", view: TMP + "absent.txt", scripted: "" });
ok("absent files read as empty", E.rows.length == 0 && ("" + E.total.getText()) == "No images will be excluded");
E.frame.dispose();

// ---- real ImageJ TIFFs, read by Image metadata.js ---------------------------------
// Each a 2-channel TIFF ImageJ writes here, its Info a ZEN table's keys
var IJ = Packages.ij.IJ;
var ZEN = ["Location = C:/nowhere/x.czi",
	"Information|Image|Channel|Id #1 = Channel:0", "Information|Image|Channel|Id #2 = Channel:1",
	"Information|Image|Channel|Name #1 = DAPI", "Information|Image|Channel|Name #2 = EGFP",
	"Information|Image|Channel|Reflector #1 = 49 DAPI", "Information|Image|Channel|Reflector #2 = 38 HE eGFP",
	"Information|Image|Channel|ExposureTime #1 = 300000000", "Information|Image|Channel|ExposureTime #2 = 150000000",
	"Information|Image|ObjectiveRef|Id = Objective:1", "Information|Instrument|Objective|Id = Objective:1",
	"Information|Instrument|Objective|Manufacturer|Model = EC Plan-Neofluar 40x/1.30 Oil M27",
	"Scaling|Distance|Id #1 = X", "Scaling|Distance|Id #2 = Y", "Scaling|Distance|Value #1 = 1E-07", "Scaling|Distance|Value #2 = 1E-07"].join("\n");
function makeTif(name, info, pw) {
	var imp = IJ.createImage("t", "16-bit black", 64, 64, 2, 1, 1);
	if (info !== null) imp.setProperty("Info", info);
	var cal = imp.getCalibration();
	cal.pixelWidth = pw;
	cal.pixelHeight = pw;
	cal.setUnit("micron");
	IJ.saveAsTiff(imp, TMP + name);
	imp.close();
	return TMP + name;
}
var t1 = makeTif("a.tif", ZEN, 0.1);
var t2 = makeTif("b.tif", ZEN, 0.2);
var t3 = makeTif("c.tif", null, 0.1);
var t4 = makeTif("d.tif", ZEN.replace("Reflector #2 = 38 HE eGFP", "Reflector #2 = 45 Texas Red"), 0.1);
var R1 = A.record(t1, 0);
ok("record: a TIFF read from its own Info", R1.Error == "" && R1.Route == "info" && R1.Channels == "2" && R1.Name.join("|") == "DAPI|EGFP"
	&& R1.Cube.join("|") == "49 DAPI|38 HE eGFP" && R1.Exposure.join("|") == "300|150" && R1.Objective == "EC Plan-Neofluar 40x/1.30 Oil M27"
	&& Math.abs(Number(R1.PixelX) - 0.1) < 1e-9 && R1.Conflicts == "");
// The reader names a pixel conflict by the calculator's field, Pixel
// calibration
var R2 = A.record(t2, 0);
ok("record: a calibration that disagrees with the Info leaves the pixel size not stated, and says so", R2.PixelX == "" && R2.Conflicts.indexOf("Pixel calibration") == 0);
var R3 = A.record(t3, 0);
ok("record: a TIFF with no Info, its calibration alone", R3.Route == "calibration only" && R3.Cube.join("|") == "|" && Math.abs(Number(R3.PixelX) - 0.1) < 1e-9);
ok("record: a missing file is an error, never a throw", A.record(TMP + "none.tif", 0).Error != "");
var of1 = ("" + A.offer(t1, 0)).split("\n");
ok("offer: OK, a line per stated setting, its tick, the route", of1[0] == "OK"
	&& of1.indexOf("Channel settings\tcube\tFilter cube\tCh1 49 DAPI" + DOT + "Ch2 38 HE eGFP\t1") > 0
	&& of1.indexOf("Channel settings\texposure\tExposure\tCh1 300 ms" + DOT + "Ch2 150 ms\t0") > 0
	&& of1.indexOf("General settings\tpixel\tPixel calibration\t0.1 " + UM + " per pixel\t1") > 0 && of1[of1.length - 1] == "route\tinfo");
var of2 = "" + A.offer(t2, 0);
ok("offer: a setting stated two ways not offered, and named", of2.indexOf("\tpixel\t") < 0 && of2.indexOf("\nconflicts\tPixel calibration") > 0);
ok("offer: an unreadable representative answers ERROR", ("" + A.offer(TMP + "none.tif", 0)).indexOf("ERROR|") == 0);
A.writeText(TMP + "tl.txt", "0\t" + t1 + "\t0\ta.tif\n1\t" + t2 + "\t0\tb.tif\n2\t" + t3 + "\t0\tc.tif\n3\t" + t4 + "\t0\td.tif\n4\t" + TMP + "none.tif\t0\tnone.tif\n");
// readChunk appends, and the other engine's run may have left this file
A.writeText(TMP + "tr.txt", "");
var rc = "" + A.readChunk(TMP + "tl.txt", TMP + "tr.txt", 0, 3);
rc = rc + " " + A.readChunk(TMP + "tl.txt", TMP + "tr.txt", 3, 3);
ok("readChunk: two chunks, one unreadable", rc == "OK|3|0 OK|2|1" && A.lines(A.readText(TMP + "tr.txt")).length == 5);
J = ("" + A.judge(TMP + "tl.txt", TMP + "tr.txt", 0, t1, "identity,cube,objective,pixel", TMP + "tm.txt", TMP + "tv.txt", TMP + "tw.txt")).split("\n");
ok("judge on the TIFFs: the other cube named, no cube and a pixel size stated two ways never", J.length == 2 && J[0] == "OK|3|1|0|1"
	&& J[1] == "cube\tFilter cube\tCh2 is 45 Texas Red, not 38 HE eGFP\t1" && A.readText(TMP + "tm.txt") == "cube\t3\tCh2\n");
J = ("" + A.judge(TMP + "tl.txt", TMP + "tr.txt", -1, t1, "identity,cube,objective,pixel", TMP + "tm2.txt", TMP + "tv2.txt", TMP + "tw2.txt")).split("\n");
ok("judge: a representative the list does not hold is read from its path", J.length == 2 && J[0] == "OK|4|1|0|1" && J[1].split("\t")[3] == "1");
ok("decide: Keep in any case", ("" + A.decide(TMP + "tm.txt", "cube=Keep\nbutton=Continue", TMP + "tf.txt")) == "OK|0|1");
ok("identity shows a light source wavelength beside excitation and emission", A.value(rec({ LightWavelength: ["640", ""] }), "identity", 0) == "AF647, 653 / 668 nm, light source 640 nm"
	&& A.value(rec({ Excitation: ["", ""], Emission: ["", ""], LightWavelength: ["640", ""] }), "identity", 0) == "AF647, 640 nm");

print(ENGINE + ": " + passed + " passed, " + failed + " failed");
