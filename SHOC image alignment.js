//////////////////////////////////////////////////////////////////////////////
// SHOC image alignment - the launcher
// Copyright (C) 2026 University of Rochester
// Licensed under the GNU General Public License v3.0 or later; see LICENSE.txt.
//
// The plugin's one entry in Fiji's menus (through plugins.config and
// ij.plugin.Macro_Runner). SHOC is Structural High-pass Offset Correction.
//
// THE FIRST WINDOW: how many images, a path, and how far a channel moves, a setting, each a pair of
// buttons in one section with no grey panel (Options sheet.js, buttons rows),
// and Proceed refused until both are chosen:
//   how many images      Single image or Many images, nothing picked to start
//   how far a channel    Align to integer, the default, on to start, or
//   moves          Align to decimal, the moved channels resampled
//                        (Bicubic). "whole" and "subpixel" as the keys
// Each pair spans the window, each button half of it, with what the button
// does fixed under it, the same whatever is chosen, and no heads over the
// pairs. The window has no line at its top, and the words under the buttons are
// need-to-know only.
// The Resampling calculator's button stays beside the integer or decimal
// choice, larger and muted amber (look "amber"), its line centred beside it.
// The calculator is a dialog of its own (Shared scripts/Sampling calculator.js,
// reading files with Image metadata.js) that says whether images are sampled
// finely enough for a shift by part of a pixel. It opens over the
// first window, owned by it, which stays up with its choices as they are,
// and it sets nothing.
//
// WHAT TO CORRECT IS ASKED ONCE THE IMAGE IS ON SCREEN: Channel
// alignment, with Per-image offset or Deterministic offset under it, and
// Drift correction, in the programs' corrections window.
//
// PROGRAM SETTINGS: a button in the window's bottom row, left of Calculate channel
// offset from beads, that opens Shared scripts/Program settings.js over the
// first window, owned by it, as the Resampling calculator opens. The first
// window stays up with its choices as they are, and the button answers
// nothing. The window reads and writes the programs' own settings file (the
// search range, high-pass filter, structure score cutoff, candidate margin and
// outlier distance), which every later run reads.
//
// CALCULATE CHANNEL OFFSET FROM BEADS is a button at
// the window's bottom right: Calculate offset finds something rather than
// applying it, so it is its own interface. It asks Single image or Many
// images in a window of its own, then runs the same program as Calculate
// offset, which writes no image, so it asks no integer or decimal question.
//
// The chosen program (Align single image or Align many images) runs with the
// plugin's folder as its argument, from which it loads its windows, with the
// run in the Java system property channel.alignment.offset (calculate for
// Calculate channel offset from beads, align for an alignment run, whose kind
// of offset the corrections window asks) and the setting in
// channel.alignment.sampling (whole or subpixel), each read once and cleared.
// The argument stays the root alone: the end-of-run window, FluoroMAP's,
// reads it as that.
//
// NO RUN WITH AN IMAGE OPEN: the programs close every open image as
// they work, so before the first window an image open in Fiji is refused in
// words naming it, and nothing else is done (OpenImagesWords). Each program
// checks again before it reads or opens anything, in the same words.
//
// THE PROGRAM RUNS ON ITS OWN THREAD, as FluoroMAP's main menu runs its
// programs: IJ.runMacroFile is synchronous on the calling thread, and on the
// event thread it would deadlock every dialog the program opens.
//
// THE CONSOLE IS QUIET WHILE SHOC RUNS. Fiji's Console opens itself on every line that reaches
// stderr. From the first window to the chosen program's end it does not: its
// pane's window is set to null, which stops the pop-up while every line is
// still recorded (IJM Book of Laws, "pane.setWindow(null) silences the Console and
// keeps its text"), as FluoroMAP's main menu does while it is open. The window
// is found from the pane's own component, never by title, and given back
// however the run ends: a refusal, Cancel, the program's end or its failure.
// It is then as it was, opening on the next line on stderr, with everything
// written meanwhile in it. While it is quiet, Window > Console does nothing.
// Every call is wrapped: a Fiji with no Console costs nothing.
//
// WRITTEN TO THE INTERSECTION OF RHINO AND NASHORN: var only, no arrow
// functions, no trailing commas, Packages.* names.
//
// Set ROOT_OVERRIDE to the Plugin folder (trailing slash) to run from the
// Script Editor. Leave it "" for the installed layout.
//////////////////////////////////////////////////////////////////////////////

var ROOT_OVERRIDE = "";

// The plugin's name, in this one place: the window's title, every
// message, and the folder under plugins/ it is installed in
var PLUGIN_NAME = "SHOC image alignment";

var IJ = Packages.ij.IJ;
var JFile = Packages.java.io.File;

var SHEET_REL = "Shared scripts/Options sheet.js";
var SINGLE = "Align single image";
var MANY = "Align many images";
var OFFSET_PROPERTY = "channel.alignment.offset";
var SAMPLING_PROPERTY = "channel.alignment.sampling";
var CALCULATOR_REL = "Shared scripts/Sampling calculator.js";
var METADATA_REL = "Shared scripts/Image metadata.js";
var SETTINGS_REL = "Shared scripts/Program settings.js";

// What Single image and Many images take, in this one place (every kind
// is taken, flat images, z stacks, time series and z stacks over time, and the
// programs say what they found)
var COUNT_TEXTS = ["Select one image to align",
	"Select a folder of images to align. All images with matching file type will be batch aligned"];
// The bottom right button, and its own window's words, one image's said of one
// image
var CALCULATE_BUTTON = "Calculate channel offset from beads";
var CALCULATE_TEXTS = ["Measure the offset on a reference image, such as beads, and save it",
	"Measure the offset on reference images, such as beads, and save it"];
// The button left of it, and its window's title
var SETTINGS_BUTTON = "Program settings";

// NO RUN WITH AN IMAGE OPEN: close("*"), which the programs use as
// they work, discards unsaved changes without asking, so a run starts only
// when no image is open. Counted as close("*") counts them, from
// WindowManager's list, which holds a running macro's batch-mode images too.
// The words are the programs' own (RefuseIfImagesOpen): the first few images
// named, then a count of the rest
var OPEN_TITLES_SHOWN = 5;
var OPEN_IMAGES_WORDS = PLUGIN_NAME + " closes open images without saving them.\nSave and close your images, then run " + PLUGIN_NAME + " again.";

// "" when no image is open, else the refusal's words
function OpenImagesWords() {
	var ids = Packages.ij.WindowManager.getIDList();
	var n = (ids == null) ? 0 : ids.length;
	if (n < 1) return "";
	var out = (n == 1) ? "An image is open in Fiji" : n + " images are open in Fiji";
	var shown = Math.min(n, OPEN_TITLES_SHOWN);
	out += ":";
	for (var i = 0; i < shown; i++) {
		var imp = Packages.ij.WindowManager.getImage(ids[i] | 0);
		var t = (imp == null) ? "" : "" + imp.getTitle();
		out += "\n  " + (t == "" ? "Untitled" : t);
	}
	if (n > shown) out += "\n  and " + (n - shown) + " more";
	return out + "\n \n" + OPEN_IMAGES_WORDS;
}

function EnsureSlash(p) {
	var s = ("" + p).replace(/\\/g, "/");
	return (s.length > 0 && s.charAt(s.length - 1) === "/") ? s : s + "/";
}

function ReadFileUtf8(path) {
	var f = new JFile(path);
	if (!f.exists()) return null;
	return "" + new Packages.java.lang.String(Packages.java.nio.file.Files.readAllBytes(f.toPath()), "UTF-8");
}

// The override first, then the installed layout, plugins/<PLUGIN_NAME>/.
// Never guesses silently: with neither, it names both paths
function FindRoot() {
	var tried = [];
	if (ROOT_OVERRIDE !== "") tried.push(EnsureSlash(ROOT_OVERRIDE));
	tried.push(EnsureSlash("" + IJ.getDirectory("imagej")) + "plugins/" + PLUGIN_NAME + "/");
	for (var i = 0; i < tried.length; i++) {
		if (new JFile(tried[i] + SHEET_REL).exists()) return tried[i];
	}
	IJ.error(PLUGIN_NAME, PLUGIN_NAME + " could not find its files.\n\nLooked in:\n  "
		+ tried.join("\n  ") + "\n\nInstall " + PLUGIN_NAME + " again.");
	return null;
}

// A window's answer read: its button and its values, or null after telling
// the operator why there is none
function Answered(answer) {
	var a = "" + answer;
	if (a === "HEADLESS") {
		IJ.log(PLUGIN_NAME + " needs a screen.");
		return null;
	}
	if (a.indexOf("ERROR|") === 0 || a === "") {
		IJ.error(PLUGIN_NAME, PLUGIN_NAME + "'s window could not be shown:\n\n" + a);
		return null;
	}
	var out = {};
	var lines = a.split("\n");
	for (var i = 0; i < lines.length; i++) {
		var at = lines[i].indexOf("=");
		if (at > 0) out[lines[i].substring(0, at)] = lines[i].substring(at + 1);
	}
	return out;
}

// The Resampling calculator, a dialog over the first window, owned by
// it: called by the window's button on the event thread, it returns when the
// calculator is closed, and the first window stays up as it was. It sets
// nothing. A calculator that cannot be shown is said, never dropped
function Calculator(root, owner) {
	var src = ReadFileUtf8(root + CALCULATOR_REL);
	var meta = ReadFileUtf8(root + METADATA_REL);
	if (src === null || meta === null) {
		IJ.error(PLUGIN_NAME, "The Resampling calculator is not where it should be:\n\n" + root + CALCULATOR_REL
			+ "\n" + root + METADATA_REL + "\n\nInstall " + PLUGIN_NAME + " again.");
		return;
	}
	try {
		var calc = eval(src + "\nSamplingCalculator;");
		var shown = "" + calc.show({ title: CALCULATOR_NAME, root: root, metadataSource: meta, owner: owner });
		if (shown.indexOf("ERROR|") === 0) IJ.error(PLUGIN_NAME, "The Resampling calculator could not be shown:\n\n" + shown.substring(6));
	} catch (e) {
		IJ.error(PLUGIN_NAME, "The Resampling calculator could not be shown:\n\n" + e);
	}
}

// Program settings, a dialog over the first window, owned by it, as the
// calculator is: called by the window's button on the event thread, it returns
// when the window is closed, and the first window stays up as it was. A
// window that cannot be shown is said, never dropped
function Settings(root, owner) {
	var src = ReadFileUtf8(root + SETTINGS_REL);
	if (src === null) {
		IJ.error(PLUGIN_NAME, SETTINGS_BUTTON + " is not where it should be:\n\n" + root + SETTINGS_REL + "\n\nInstall " + PLUGIN_NAME + " again.");
		return;
	}
	try {
		var ps = eval(src + "\nProgramSettings;");
		var shown = "" + ps.show({ title: SETTINGS_BUTTON, name: PLUGIN_NAME, owner: owner });
		if (shown.indexOf("ERROR|") === 0) IJ.error(PLUGIN_NAME, SETTINGS_BUTTON + " could not be shown:\n\n" + shown.substring(6));
	} catch (e) {
		IJ.error(PLUGIN_NAME, SETTINGS_BUTTON + " could not be shown:\n\n" + e);
	}
}

// What each of the first window's buttons does, fixed beside or under it, need-to-know
// only, in item order per row. In one place, so a picture of the window
// draws the same words. Per-image or Deterministic offset's words are the
// corrections window's
var FIRST_TEXTS = {
	count: COUNT_TEXTS,
	sampling: ["Translation rounds to nearest whole pixel",
		"Translation resamples to exact decimal alignment"],
	calculator: "WARNING: Undersampled images must always use integer alignment. This tool helps calculate if your images are suitable for resampling"
};
// The setting's buttons and the calculator's, named in this one place: the
// calculator's title bar is its button's name
var SAMPLING_ITEMS = ["Align to integer", "Align to decimal"];
var CALCULATOR_NAME = "Resampling calculator";

// The first window's spec, its pairs opening on at's indices (-1 none).
// calculate, the Resampling calculator's action, and settings, Program
// settings', are called with the window. Calculate channel offset from
// beads at the bottom right answers the window, Program settings left of it
// does not
function FirstSpec(at, calculate, settings) {
	return {
		title: PLUGIN_NAME,
		rows: [
			{ key: "count", kind: "buttons", items: ["Single image", "Many images"], texts: FIRST_TEXTS.count,
				index: at.count, required: true, requiredText: "Choose Single image or Many images first" },
			{ key: "sampling", kind: "buttons", items: SAMPLING_ITEMS, texts: FIRST_TEXTS.sampling,
				index: at.sampling, required: true, requiredText: "Choose " + SAMPLING_ITEMS[0] + " or " + SAMPLING_ITEMS[1] + " first" },
			{ key: "calculator", kind: "button", look: "amber", label: CALCULATOR_NAME, text: FIRST_TEXTS.calculator, action: calculate }
		],
		buttons: [{ label: "Proceed", check: true }, "Cancel", { label: SETTINGS_BUTTON, right: true, action: settings },
			{ label: CALCULATE_BUTTON, right: true }],
		scripted: ""
	};
}

// The first window: how many images, and Align to integer or Align to
// decimal, with the Resampling calculator's button and Program settings',
// which open their windows over it and answer nothing. Answers an alignment run,
// { run: "align", program, sampling }, or { run: "calculate" } for the bottom
// right button, or null
function FirstWindow(sheet, root) {
	var spec = FirstSpec({ count: -1, sampling: 0 }, function(owner) { Calculator(root, owner); }, function(owner) { Settings(root, owner); });
	var got = Answered(sheet.show(spec));
	if (got === null) return null;
	if (got.button === CALCULATE_BUTTON) return { run: "calculate" };
	if (got.button !== "Proceed") return null;
	var program = (got.count === "0") ? SINGLE : (got.count === "1") ? MANY : "";
	var sampling = (got.sampling === "0") ? "whole" : (got.sampling === "1") ? "subpixel" : "";
	if (program === "" || sampling === "") return null;
	return { run: "align", program: program, sampling: sampling };
}

// Calculate channel offset from beads' own window: Single image or
// Many images, nothing picked to start, Proceed refused until one is. No
// integer or decimal question: it writes no image
function CalculateSpec(at) {
	return {
		title: CALCULATE_BUTTON,
		rows: [
			{ key: "count", kind: "buttons", items: ["Single image", "Many images"], texts: CALCULATE_TEXTS,
				index: at.count, required: true, requiredText: "Choose Single image or Many images first" }
		],
		buttons: [{ label: "Proceed", check: true }, "Cancel"],
		scripted: ""
	};
}
function CalculateWindow(sheet) {
	var got = Answered(sheet.show(CalculateSpec({ count: -1 })));
	if (got === null) return "";
	if (got.button !== "Proceed") return "";
	if (got.count === "0") return SINGLE;
	if (got.count === "1") return MANY;
	return "";
}

// The Console quieted: its pane and its window, for ConsoleBack, or
// null when there is nothing to quiet (no SciJava context, UI or Console)
function QuietConsole() {
	try {
		var c = Packages.net.imagej.legacy.IJ1Helper.getLegacyContext();
		if (c == null) return null;
		var uis = c.service(Packages.java.lang.Class.forName("org.scijava.ui.UIService", true, c.getClass().getClassLoader()));
		var ui = (uis == null) ? null : uis.getDefaultUI();
		var pane = (ui == null) ? null : ui.getConsolePane();
		if (pane == null) return null;
		var w = Packages.javax.swing.SwingUtilities.getWindowAncestor(pane.getComponent());
		if (w == null) return null;
		pane.setWindow(null);
		return { pane: pane, window: w };
	} catch (e) {
		return null;
	}
}

// The Console given back: it opens again on the next line that reaches
// stderr, and Window > Console works again
function ConsoleBack(held) {
	if (held == null) return;
	try { held.pane.setWindow(held.window); } catch (e) {}
}

// true once the chosen program's thread has started, which gives the Console
// back itself when the program ends, false for every other end
function Main() {
	// No run while an image is open, before the first window
	var openWords = OpenImagesWords();
	if (openWords !== "") {
		IJ.error(PLUGIN_NAME, openWords);
		return false;
	}
	var root = FindRoot();
	if (root === null) return false;
	var src = ReadFileUtf8(root + SHEET_REL);
	var sheet = null;
	try {
		sheet = eval(src + "\nOptionsSheet;");
	} catch (e) {
		IJ.error(PLUGIN_NAME, PLUGIN_NAME + "'s window could not be loaded:\n\n" + e);
		return false;
	}
	var first = FirstWindow(sheet, root);
	if (first === null) return false;
	var offset = "align";
	if (first.run === "calculate") {
		first.program = CalculateWindow(sheet);
		if (first.program === "") return false;
		first.sampling = "whole";
		offset = "calculate";
	}
	var path = root + first.program + ".ijm";
	if (!new JFile(path).exists()) {
		IJ.error(PLUGIN_NAME, "This program is not where it should be:\n\n" + path + "\n\nInstall " + PLUGIN_NAME + " again.");
		return false;
	}
	// The Console this run quieted, given back once the program ends
	var quiet = QUIET;
	new Packages.java.lang.Thread(new Packages.java.lang.Runnable({
		run: function() {
			try {
				Packages.java.lang.System.setProperty(OFFSET_PROPERTY, offset);
				Packages.java.lang.System.setProperty(SAMPLING_PROPERTY, first.sampling);
				IJ.runMacroFile(path, root);
			} finally {
				ConsoleBack(quiet);
			}
		}
	})).start();
	return true;
}

// The Console quiet from here to the program's end, given back here if no
// program starts
var QUIET = QuietConsole();
var STARTED = false;
try {
	STARTED = Main();
} finally {
	if (STARTED !== true) ConsoleBack(QUIET);
}
