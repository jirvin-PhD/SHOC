// Copyright (C) 2026 University of Rochester
// Licensed under the GNU General Public License v3.0 or later; see LICENSE.txt.
//
// The offsets windows of the plugin: the window that shows the offsets plot before
// anything is written, in every path, and the window that gets the offsets for
// Apply offset. Also the offsets file: reading it, finding it in a saved
// folder, and the rules an offset must meet, so the window and a harness run
// refuse in the same words. The plot itself is drawn in Offsets plot.js.
//
// Loaded by both programs from the root the launcher passes, Offsets plot.js
// first, the two evaluated as one through eval("script") with one call
// appended, as every script-built window is. The entry points:
//
//   OffsetsWindows.plotImage(spec, s)     the offsets plot as a BufferedImage, at
//                                         scale s (1 for the saved picture), from
//                                         OffsetsPlot.image
//   OffsetsWindows.savePlot(spec, path)   the plot written as a PNG: OK or ERROR|
//   OffsetsWindows.showPlot(spec)         the plot in a window with two buttons,
//                                         waited on: button=<label>, CLOSED or
//                                         HEADLESS
//   OffsetsWindows.source(spec)           Apply offset's window: where the offsets
//                                         come from, shown before anything is
//                                         applied (THE ANSWER below)
//   OffsetsWindows.sourcePicture(spec, path, how)
//                                         that window's content as a PNG, drawn
//                                         headless, after how is pressed ("",
//                                         "typed", "folder <path>", "last" or,
//                                         with spec.beads, "beads")
//   OffsetsWindows.load(folder, details, file, n, w, h, what, sub)
//                                         a saved folder's offsets, checked:
//                                         OK|<ref>|<x,..>|<y,..>|<sx,..>|<sy,..>
//                                         or REFUSE|<words>. x, y are the
//                                         offsets to move by: whole pixels, or
//                                         when sub is true (Align to decimal) the
//                                         sub-pixel medians where the file
//                                         states them. sx, sy are those medians,
//                                         none where it states none
//   OffsetsWindows.loadLast(last, n, w, h, what, sub)   the same for the last ones
//   OffsetsWindows.loadTyped(ref, xs, ys, n, w, h, what, sub)   the same for
//                                         typed ones, as strings (a harness's):
//                                         decimals only when sub is true
//   OffsetsWindows.check(n, w, h, ref, xs, ys, what, sub)  "" or the refusal
//   OffsetsWindows.writeText(path, text)  a small file in UTF-8: OK or ERROR|
//
// All but showPlot and source are pure and run headless.
//
// THE PLOT WINDOW'S SPEC, one JavaScript object literal: the plot's own fields
// (Offsets plot.js: heading, kind, reference, images, channels, pixel) and
//   title      the window's title
//   note       lines at the window's top, "\n" between them. No heading in
//              the window repeats its title
//   warn       amber lines over the buttons; "" for none
//   buttons    [ primary, other ]
//   scripted   "" for the operator; anything else is returned as it stands
//
// THE SOURCE WINDOW'S SPEC:
//   title, note   as the plot's
//   names      the channels' words, one per channel
//   n          the channel count the offsets must have
//   w, h       the image's width and height, px (an offset may not crop it away)
//   what       "the image" or "the representative image", for the refusals
//   reference  the channel the typed offsets start with as the reference
//   details    the details folder's name, file the offsets file's name
//   last       null, or { from, when, names, reference, x, y, sx, sy } from
//              the config, sx and sy the sub-pixel medians as text, "none"
//              for a channel with none
//   sub        true when Align to decimal was chosen: typed offsets may have
//              decimals, and a saved folder's or the last offsets move by their
//              sub-pixel medians
//   warn       amber lines under the table
//   scripted   as the plot's
//   beads      optional (FluoroMAP's Global): { label, note, chosen },
//              the caller's bead calculation as a fourth way, first in the
//              row, label its button, note the line under it and chosen the
//              line under the table once it is chosen, each with a default.
//              Chosen, the table empties and is fixed, and Continue answers
//              at once. Without it, the three ways as they were
//   last       is the caller's alone: the window reads no store of its own
//   The caller's names in SHOC's sentences, each optional, SHOC's
//   words without it:
//   decimalName  the decimal choice's name in the typed refusal, "Decimals
//              need <name>" (SHOC's "Align to decimal")
//   folderNote the line under Choose saved offsets, whole (SHOC's "A folder
//              saved by Calculate channel offset from beads")
//   savedBy    what saves an offsets folder, in the refusal of a file
//              without its columns, "so it was not saved by <savedBy>"
//              (SHOC's "Calculate channel offset from beads")
//
// THE ANSWER from source: lines joined by "\n"
//   button=Continue        then source=typed|folder|last, folder=<path>,
//                          reference=<k>, x=<x1,x2,..>, y=<y1,y2,..>, and
//                          sx=, sy= the sub-pixel medians, none where there
//                          are none (typed ones are their own when sub). The plot
//                          of these offsets comes next, and Apply offsets there.
//                          Or source=beads alone: the caller calculates
//                          the offsets
//   button=Cancel, CLOSED, or HEADLESS
//
// A FRAME, NOT A DIALOG OWNED BY IMAGEJ, drawn in Setup's materials (End of
// run.js's palette and button). ES5 for both engines (rulebook, Which JavaScript
// engine answers): var only, Packages.* names, object-literal adapters,
// Color(int), and every drawString coordinate an int (x | 0).

var OffsetsWindows = {
	BG: 0xF0F0F0,
	CARD: 0xFFFFFF,
	INK: 0x1A1A1A,
	SOFT: 0x505050,
	MUTED: 0x8A8A8A,
	FRAME: 0xC4C4C4,
	EDGE: 0xA8A8A8,
	GREY: 0xE4E4E4,
	BLUE: 0x0067C0,
	RED: 0xC42B1C,
	AMBER: 0x9D5D00,

	// The choice buttons' line width in the source window, px
	CHOICE_W: 200,

	str: function(v) { return (v == null) ? "" : ("" + v); },
	trim: function(s) { return this.str(s).replace(/^\s+|\s+$/g, ""); },
	escape: function(s) {
		return ("" + s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
	},
	families: null,
	hasFamily: function(name) {
		if (this.families == null) {
			this.families = {};
			var f = Packages.java.awt.GraphicsEnvironment.getLocalGraphicsEnvironment().getAvailableFontFamilyNames();
			for (var i = 0; i < f.length; i++) this.families["" + f[i]] = true;
		}
		return this.families[name] === true;
	},
	face: function(style, size) {
		var awt = Packages.java.awt;
		return new awt.Font(this.hasFamily("Segoe UI") ? "Segoe UI" : "SansSerif", style, size);
	},

	// ======================== the offsets file =========================

	// One line of a CSV file into its fields, quotes taken off ("" in a quoted
	// field is one quote)
	csvFields: function(line) {
		var out = [], cur = "", q = false;
		for (var i = 0; i < line.length; i++) {
			var c = line.charAt(i);
			if (q) {
				if (c == "\"") {
					if (i + 1 < line.length && line.charAt(i + 1) == "\"") { cur = cur + "\""; i++; }
					else q = false;
				} else cur = cur + c;
			} else if (c == "\"") q = true;
			else if (c == ",") { out.push(cur); cur = ""; }
			else cur = cur + c;
		}
		out.push(cur);
		return out;
	},

	whole: function(s) { return /^[+-]?[0-9]+$/.test(this.trim(s)); },
	decimal: function(s) { return /^[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)$/.test(this.trim(s)); },

	// The offsets file's text: { ok, n, names, roles, images, x, y, sx, sy, ref }
	// or { ok: false, why }. Its columns are found by name, Channel, Shift_X_px
	// and Shift_Y_px needed; the channels numbered 1, 2, 3 in order; each shift a
	// whole number of pixels. ref is the row whose Role is Reference, else 0
	parse: function(text, file, savedBy) {
		var lines = this.str(text).replace(/\r/g, "").split("\n");
		var bad = function(why) { return { ok: false, why: why }; };
		if (lines.length < 1 || this.trim(lines[0]) == "") return bad(file + " is empty");
		var head = this.csvFields(lines[0]);
		var col = {};
		for (var i = 0; i < head.length; i++) col[this.trim(head[i])] = i;
		var need = ["Channel", "Shift_X_px", "Shift_Y_px"];
		for (var k = 0; k < need.length; k++) {
			if (!(need[k] in col)) return bad(file + " has no " + need[k] + " column, so it was not saved by " + (this.str(savedBy) != "" ? this.str(savedBy) : "Calculate channel offset from beads"));
		}
		var get = function(f, name) { return (name in col && col[name] < f.length) ? f[col[name]] : ""; };
		var P = { ok: true, n: 0, names: [], roles: [], images: [], x: [], y: [], sx: [], sy: [], ref: 0 };
		for (var r = 1; r < lines.length; r++) {
			if (this.trim(lines[r]) == "") continue;
			var f = this.csvFields(lines[r]);
			var ch = this.trim(get(f, "Channel"));
			if (ch != "" + (P.n + 1)) return bad("The channels in " + file + " are out of order: row " + r + " is channel " + ch);
			var x = get(f, "Shift_X_px"), y = get(f, "Shift_Y_px");
			if (!this.whole(x) || !this.whole(y)) return bad("Channel " + ch + "'s shift in " + file + " is not a whole number of pixels");
			P.n++;
			P.x.push(parseInt(this.trim(x), 10));
			P.y.push(parseInt(this.trim(y), 10));
			P.names.push(this.trim(get(f, "Channel_Name")));
			var role = this.trim(get(f, "Role"));
			P.roles.push(role);
			if (role.toLowerCase() == "reference" && P.ref == 0) P.ref = P.n;
			P.images.push(this.trim(get(f, "Images")));
			P.sx.push(this.trim(get(f, "Subpixel_X_px")));
			P.sy.push(this.trim(get(f, "Subpixel_Y_px")));
		}
		if (P.n < 2) return bad(file + " has " + (P.n == 1 ? "one channel" : "no channels") + ", but offsets need at least two");
		return P;
	},

	readFile: function(path) {
		var f = new Packages.java.io.File("" + path);
		if (!f.isFile()) return null;
		return "" + new Packages.java.lang.String(Packages.java.nio.file.Files.readAllBytes(f.toPath()), "UTF-8");
	},

	slash: function(p) {
		var s = this.str(p).replace(/\\/g, "/");
		return (s.length > 0 && s.charAt(s.length - 1) != "/") ? s + "/" : s;
	},

	// The offsets file in a saved folder: in it, or in its details folder, or,
	// when the folder chosen is the details folder, in the folder above; ""
	find: function(folder, details, file) {
		var d = this.slash(folder);
		var tries = [d + file, d + details + "/" + file];
		if (this.leaf(d).toLowerCase() == this.str(details).toLowerCase()) {
			var up = d.replace(/\/+$/, "");
			up = up.substring(0, up.lastIndexOf("/") + 1);
			if (up != "") tries.push(up + file);
		}
		for (var i = 0; i < tries.length; i++) {
			if (new Packages.java.io.File(tries[i]).isFile()) return tries[i];
		}
		return "";
	},

	// THE RULES an offset meets, the same for every source: one per channel of
	// the images, the reference at 0, 0, whole pixels unless sub (Sub-pixel), and none so large that the crop leaves nothing: the largest rounded
	// up, or when one moves by part of a pixel its whole pixels plus 2, as the
	// programs crop (FillMoves). "" when they hold, else the words that refuse
	// them
	check: function(n, w, h, ref, xs, ys, what, sub) {
		if (xs.length != n) return "These offsets are for " + xs.length + " channels, but " + what + " has " + n;
		if (ref < 1 || ref > n) return "These offsets have no reference channel";
		if (xs[ref - 1] != 0 || ys[ref - 1] != 0) return "The reference channel's offset must be 0, 0";
		var mx = 0, my = 0, part = false;
		for (var i = 0; i < n; i++) {
			if (isNaN(xs[i]) || isNaN(ys[i])) return "Channel " + (i + 1) + "'s offset is not a number";
			if (sub !== true && (Math.floor(xs[i]) != xs[i] || Math.floor(ys[i]) != ys[i])) return "Channel " + (i + 1) + "'s offset is not a whole number of pixels";
			mx = Math.max(mx, Math.abs(xs[i]));
			my = Math.max(my, Math.abs(ys[i]));
			if (Math.round(xs[i] * 1000) % 1000 != 0 || Math.round(ys[i] * 1000) % 1000 != 0) part = true;
		}
		var cx = part ? Math.floor(mx) + 2 : Math.ceil(mx), cy = part ? Math.floor(my) + 2 : Math.ceil(my);
		if (2 * cx >= w) return "An x offset of " + mx + " px crops away all of " + what + " (" + w + " px wide)";
		if (2 * cy >= h) return "A y offset of " + my + " px crops away all of " + what + " (" + h + " px tall)";
		return "";
	},

	// The offsets to move by and the sub-pixel medians, from whole offsets and
	// the medians as text ("" or none where there is none): { x, y, sx, sy, why },
	// sx and sy null where unknown. Sub-pixel (sub) moves by a median where
	// there is one, else by the whole offset
	pick: function(xs, ys, sxs, sys, sub) {
		var O = { x: [], y: [], sx: [], sy: [], why: "" };
		for (var i = 0; i < xs.length; i++) {
			var a = this.trim(sxs != null && i < sxs.length ? sxs[i] : "");
			var b = this.trim(sys != null && i < sys.length ? sys[i] : "");
			var known = (a != "" && b != "" && a != "none" && b != "none");
			if (known && (!this.decimal(a) || !this.decimal(b))) {
				O.why = "Channel " + (i + 1) + "'s sub-pixel offset is not a number";
				return O;
			}
			O.sx.push(known ? parseFloat(a) : null);
			O.sy.push(known ? parseFloat(b) : null);
			O.x.push((sub === true && known) ? parseFloat(a) : +xs[i]);
			O.y.push((sub === true && known) ? parseFloat(b) : +ys[i]);
		}
		return O;
	},

	// A list of sub-pixel medians as the answer gives them, none for unknown
	medians: function(v) {
		var out = [];
		for (var i = 0; i < v.length; i++) out.push(v[i] == null ? "none" : "" + v[i]);
		return out.join(",");
	},

	answerOf: function(ref, xs, ys, sxs, sys) {
		return ref + "|" + xs.join(",") + "|" + ys.join(",") + "|" + this.medians(sxs) + "|" + this.medians(sys);
	},

	// A saved folder's offsets, found, read and checked: P with O, the offsets
	// to move by and the medians (pick)
	loadParsed: function(folder, details, file, n, w, h, what, sub, savedBy) {
		var path = this.find(folder, details, file);
		if (path == "") return { why: "No " + file + " in " + this.slash(folder) };
		var P = this.parse(this.readFile(path), file, savedBy);
		if (!P.ok) return { why: P.why };
		var O = this.pick(P.x, P.y, P.sx, P.sy, sub);
		if (O.why != "") return { why: O.why + " in " + file };
		var why = this.check(n, w, h, P.ref, O.x, O.y, what, sub);
		if (why != "") return { why: why };
		P.O = O;
		P.path = path;
		P.why = "";
		return P;
	},
	load: function(folder, details, file, n, w, h, what, sub) {
		var P = this.loadParsed(folder, details, file, n, w, h, what, sub);
		if (P.why != "") return "REFUSE|" + P.why;
		return "OK|" + this.answerOf(P.ref, P.O.x, P.O.y, P.O.sx, P.O.sy);
	},
	// The last offsets: O as pick makes it, or { why }
	lastPicked: function(last, n, w, h, what, sub) {
		if (last == null) return { why: "No offsets have been calculated yet" };
		var O = this.pick(last.x, last.y, last.sx, last.sy, sub);
		if (O.why != "") return O;
		var why = this.check(n, w, h, last.reference, O.x, O.y, what, sub);
		if (why != "") return { why: why };
		return O;
	},
	loadLast: function(last, n, w, h, what, sub) {
		var O = this.lastPicked(last, n, w, h, what, sub);
		if (O.why != "") return "REFUSE|" + O.why;
		return "OK|" + this.answerOf(last.reference, O.x, O.y, O.sx, O.sy);
	},
	// One typed value: its words when it is not a number the choice allows
	typedRefusal: function(who, sub, decimalName) {
		if (sub === true) return "Enter " + who + "'s offset as a number, such as 1.25 or -0.5";
		return "Enter " + who + "'s offset in whole pixels, such as 2 or -1. Decimals need " + (this.str(decimalName) != "" ? this.str(decimalName) : "Align to decimal");
	},
	// Typed offsets as a harness gives them, strings: the window's rules and
	// words. Align to decimal's typed offsets are their own sub-pixel medians
	loadTyped: function(ref, xs, ys, n, w, h, what, sub) {
		var X = [], Y = [], SX = [], SY = [];
		var m = Math.min(xs.length, ys.length);
		for (var i = 0; i < m; i++) {
			var ok = (sub === true) ? (this.decimal(xs[i]) && this.decimal(ys[i])) : (this.whole(xs[i]) && this.whole(ys[i]));
			if (!ok) return "REFUSE|" + this.typedRefusal("Channel " + (i + 1), sub);
			X.push(parseFloat(this.trim(xs[i])));
			Y.push(parseFloat(this.trim(ys[i])));
			SX.push(sub === true ? X[i] : null);
			SY.push(sub === true ? Y[i] : null);
		}
		var why = this.check(n, w, h, ref, X, Y, what, sub);
		if (why != "") return "REFUSE|" + why;
		return "OK|" + this.answerOf(ref, X, Y, SX, SY);
	},

	// A run's log, for the plot of Apply offset's offsets: per row the image, the
	// channel, the result and the sub-pixel shift, found by the header's names,
	// a tab between and a line each, after a first line OK. NONE|<why> when the
	// file is not a log
	logRows: function(path) {
		var text = this.readFile(path);
		if (text == null) return "NONE|no file";
		var lines = this.str(text).replace(/\r/g, "").split("\n");
		var head = this.csvFields(lines[0]);
		var col = {};
		for (var i = 0; i < head.length; i++) col[this.trim(head[i])] = i;
		var need = ["Image", "Channel", "Result", "Subpixel_X_px", "Subpixel_Y_px"];
		for (var k = 0; k < need.length; k++) {
			if (!(need[k] in col)) return "NONE|no " + need[k] + " column";
		}
		var out = ["OK"];
		for (var r = 1; r < lines.length; r++) {
			if (this.trim(lines[r]) == "") continue;
			var f = this.csvFields(lines[r]);
			var row = [];
			for (k = 0; k < need.length; k++) {
				var at = col[need[k]];
				row.push(this.trim(at < f.length ? f[at] : "").replace(/[\t\n]/g, " "));
			}
			out.push(row.join("\t"));
		}
		return out.join("\n");
	},

	writeText: function(path, text) {
		try {
			var f = new Packages.java.io.File("" + path);
			var bytes = new Packages.java.lang.String("" + text).getBytes("UTF-8");
			Packages.java.nio.file.Files.write(f.toPath(), bytes);
			return "OK";
		} catch (e) {
			return "ERROR|" + e;
		}
	},

	// ============================ the plot =============================

	// The plot is drawn in Offsets plot.js, loaded ahead of this script, so its
	// design changes in that one file
	plotImage: function(spec, s) { return OffsetsPlot.image(spec, s); },

	savePlot: function(spec, path) {
		try {
			var img = this.plotImage(spec, 1);
			var f = new Packages.java.io.File("" + path);
			if (!Packages.javax.imageio.ImageIO.write(img, "png", f)) return "ERROR|no PNG writer";
			return "OK";
		} catch (e) {
			return "ERROR|" + e;
		}
	},

	// ========================= shared Swing parts =======================

	label: function(text, font, color) {
		var sw = Packages.javax.swing;
		var l = new sw.JLabel(text == "" ? " " : text);
		l.setFont(font);
		l.setForeground(new Packages.java.awt.Color(color));
		l.setAlignmentX(0);
		return l;
	},

	lines: function(panel, text, font, color) {
		var L = this.str(text).replace(/\r/g, "").split("\n");
		for (var i = 0; i < L.length; i++) {
			if (this.trim(L[i]) == "") continue;
			panel.add(this.label(this.escapeless(L[i]), font, color));
		}
	},
	// A line as a label shows it: plain text, never read as HTML
	escapeless: function(s) { return (this.str(s).toLowerCase().indexOf("<html>") == 0) ? " " + s : s; },

	button: function(label, filled) {
		var awt = Packages.java.awt;
		var sw = Packages.javax.swing;
		var b = new sw.JButton("" + label);
		b.setUI(new sw.plaf.basic.BasicButtonUI());
		b.setFont(this.face(awt.Font.BOLD, 14));
		b.setBackground(new awt.Color(filled ? this.BLUE : this.GREY));
		b.setForeground(new awt.Color(filled ? 0xFFFFFF : this.INK));
		b.setBorder(sw.BorderFactory.createCompoundBorder(
			sw.BorderFactory.createLineBorder(new awt.Color(filled ? this.BLUE : this.EDGE), 1),
			sw.BorderFactory.createEmptyBorder(10, 18, 10, 18)));
		b.setOpaque(true);
		b.setFocusPainted(false);
		b.setCursor(awt.Cursor.getPredefinedCursor(awt.Cursor.HAND_CURSOR));
		return b;
	},

	// The answer, once: the first press or close wins
	finish: function(T, answer) {
		if (T.answer != null) return;
		T.answer = "" + answer;
		T.reply.set(T.answer);
		T.latch.countDown();
	},

	newState: function() {
		return { answer: null,
			reply: new Packages.java.util.concurrent.atomic.AtomicReference(),
			latch: new Packages.java.util.concurrent.CountDownLatch(1) };
	},

	// Every component laid out at its size, for a picture drawn headless
	layoutTree: function(c) {
		c.doLayout();
		var kids = c.getComponents();
		for (var i = 0; i < kids.length; i++) this.layoutTree(kids[i]);
	},
	panelPicture: function(panel, path) {
		var awt = Packages.java.awt;
		var d = panel.getPreferredSize();
		panel.setSize(d);
		this.layoutTree(panel);
		var img = new awt.image.BufferedImage(Math.max(1, d.width) | 0, Math.max(1, d.height) | 0, awt.image.BufferedImage.TYPE_INT_RGB);
		var g = img.createGraphics();
		g.setRenderingHint(awt.RenderingHints.KEY_TEXT_ANTIALIASING, awt.RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
		panel.printAll(g);
		g.dispose();
		if (!Packages.javax.imageio.ImageIO.write(img, "png", new Packages.java.io.File("" + path))) return "ERROR|no PNG writer";
		return "OK";
	},

	// A frame with the content, centred a third of the way down the usable
	// screen, shown, and waited on; then taken down on the event thread
	present: function(make) {
		if (Packages.java.awt.GraphicsEnvironment.isHeadless()) return "HEADLESS";
		var sw = Packages.javax.swing;
		var box = { T: null };
		sw.SwingUtilities.invokeAndWait(new Packages.java.lang.Runnable({ run: function() {
			var T = make();
			box.T = T;
			var area = Packages.java.awt.GraphicsEnvironment.getLocalGraphicsEnvironment().getMaximumWindowBounds();
			var x = area.x + Math.max(0, Math.floor((area.width - T.frame.getWidth()) / 2));
			var y = area.y + Math.max(0, Math.floor((area.height - T.frame.getHeight()) / 3));
			T.frame.setLocation(x | 0, y | 0);
			T.frame.setVisible(true);
			T.frame.setAlwaysOnTop(true);
			T.frame.toFront();
			T.frame.setAlwaysOnTop(false);
			if (T.focus != null) T.focus.requestFocusInWindow();
		} }));
		var T = box.T;
		try {
			T.latch.await();
		} catch (e) {
			// The program was stopped while the window was up
			T.reply.compareAndSet(null, "CLOSED");
		}
		var fr = T.frame;
		sw.SwingUtilities.invokeLater(new Packages.java.lang.Runnable({ run: function() { fr.dispose(); } }));
		var answer = T.reply.get();
		return (answer == null) ? "CLOSED" : "" + answer;
	},

	frameFor: function(T, title, root) {
		var awt = Packages.java.awt;
		var sw = Packages.javax.swing;
		var self = this;
		var f = new sw.JFrame("" + title);
		var ijFrame = Packages.ij.IJ.getInstance();
		if (ijFrame != null) {
			if (ijFrame.getIconImage() != null) f.setIconImage(ijFrame.getIconImage());
		}
		f.setDefaultCloseOperation(sw.WindowConstants.DO_NOTHING_ON_CLOSE);
		var none = function(e) {};
		f.addWindowListener(new awt.event.WindowListener({
			windowClosing: function(e) { self.finish(T, "CLOSED"); },
			windowOpened: none, windowClosed: none, windowIconified: none,
			windowDeiconified: none, windowActivated: none, windowDeactivated: none
		}));
		f.setContentPane(root);
		f.pack();
		T.frame = f;
		if (T.first != null) f.getRootPane().setDefaultButton(T.first);
		return f;
	},

	// ========================= the plot window ==========================

	// The content: note, the plot (scaled to fit the screen's height),
	// the warning, and the two buttons, the first blue and on Enter
	plotPanel: function(spec, T, s) {
		var awt = Packages.java.awt;
		var sw = Packages.javax.swing;
		var self = this;
		var root = new sw.JPanel();
		root.setLayout(new sw.BoxLayout(root, sw.BoxLayout.Y_AXIS));
		root.setBackground(new awt.Color(this.BG));
		root.setBorder(sw.BorderFactory.createEmptyBorder(18, 20, 18, 20));
		// No heading: the title bar names the window
		if (this.str(spec.note) != "") {
			this.lines(root, spec.note, this.face(awt.Font.PLAIN, 14), this.INK);
			root.add(sw.Box.createVerticalStrut(12));
		}
		var pic = new sw.JLabel(new sw.ImageIcon(this.plotImage(spec, s)));
		pic.setAlignmentX(0);
		pic.setBorder(sw.BorderFactory.createLineBorder(new awt.Color(this.FRAME), 1));
		root.add(pic);
		if (this.str(spec.warn) != "") {
			root.add(sw.Box.createVerticalStrut(12));
			this.lines(root, spec.warn, this.face(awt.Font.BOLD, 13), this.AMBER);
		}
		root.add(sw.Box.createVerticalStrut(16));
		var row = new sw.JPanel(new awt.FlowLayout(awt.FlowLayout.LEFT, 0, 0));
		row.setBackground(new awt.Color(this.BG));
		row.setAlignmentX(0);
		var labels = spec.buttons ? spec.buttons : ["OK", "Cancel"];
		for (var k = 0; k < labels.length; k++) {
			var b = this.button(labels[k], k == 0);
			b.addActionListener(this.press(T, "button=" + labels[k]));
			if (k > 0) row.add(sw.Box.createHorizontalStrut(12));
			row.add(b);
			if (k == 0) T.first = b;
		}
		root.add(row);
		T.focus = T.first;
		return root;
	},

	press: function(T, answer) {
		var self = this;
		return new Packages.java.awt.event.ActionListener({ actionPerformed: function(e) { self.finish(T, answer); } });
	},

	// The scale that keeps the window on the usable screen: its fixed parts
	// take about 250 px of height
	fitScale: function(spec) {
		var area = Packages.java.awt.GraphicsEnvironment.getLocalGraphicsEnvironment().getMaximumWindowBounds();
		var size = OffsetsPlot.size();
		return Math.min(1, (area.height - 250) / size[1], (area.width - 60) / (size[0] + 40));
	},

	showPlot: function(spec) {
		if (this.str(spec.scripted) != "") return this.str(spec.scripted);
		var self = this;
		return this.present(function() {
			var T = self.newState();
			var s = Math.max(0.5, self.fitScale(spec));
			var root = self.plotPanel(spec, T, s);
			self.frameFor(T, spec.title, root);
			return T;
		});
	},

	// ======================== the source window =========================

	// The window's parts and its state: T.src ("", typed, folder, last or beads),
	// T.ref (1-based), T.fromText, the rows' controls. Built without a frame,
	// so a picture of it can be drawn headless
	sourcePanel: function(spec, T) {
		var awt = Packages.java.awt;
		var sw = Packages.javax.swing;
		var self = this;
		var n = spec.names ? spec.names.length : 0;
		T.spec = spec;
		T.n = n;
		T.src = "";
		T.folder = "";
		T.sx = null;
		T.sy = null;
		T.ref = (spec.reference >= 1 && spec.reference <= n) ? spec.reference : 1;
		T.fx = []; T.fy = []; T.radios = [];
		var bg = new awt.Color(this.BG);
		var root = new sw.JPanel();
		root.setLayout(new sw.BoxLayout(root, sw.BoxLayout.Y_AXIS));
		root.setBackground(bg);
		root.setBorder(sw.BorderFactory.createEmptyBorder(18, 20, 18, 20));
		// No heading: the title bar names the window
		if (this.str(spec.note) != "") {
			this.lines(root, spec.note, this.face(awt.Font.PLAIN, 14), this.INK);
			root.add(sw.Box.createVerticalStrut(16));
		}

		// The three ways to the offsets, side by side, a line under each, and
		// with spec.beads the caller's bead calculation first
		var lastLine = "None calculated yet";
		if (spec.last != null) lastLine = "Calculated " + this.str(spec.last.when) + ", in " + this.leaf(spec.last.from);
		var ways = [
			{ key: "typed", label: "Type offsets", note: spec.sub === true ? "In pixels, decimals allowed" : "In whole pixels" },
			{ key: "folder", label: "Choose saved offsets", note: this.str(spec.folderNote) != "" ? this.str(spec.folderNote) : "A folder saved by Calculate channel offset from beads" },
			{ key: "last", label: "Use last calculated offsets", note: lastLine }
		];
		if (spec.beads) ways.unshift({ key: "beads", label: this.beadsWords(spec).label, note: this.beadsWords(spec).note });
		var grid = new sw.JPanel(new awt.GridLayout(1, ways.length, 16, 0));
		grid.setBackground(bg);
		grid.setAlignmentX(0);
		T.ways = {};
		for (var k = 0; k < ways.length; k++) {
			var col = new sw.JPanel();
			col.setLayout(new sw.BoxLayout(col, sw.BoxLayout.Y_AXIS));
			col.setBackground(bg);
			var b = this.button(ways[k].label, false);
			b.setFont(this.face(awt.Font.BOLD, 13));
			b.setAlignmentX(0);
			b.setMaximumSize(new awt.Dimension(32767, b.getPreferredSize().height));
			if (ways[k].key == "last" && spec.last == null) {
				b.setEnabled(false);
				b.setForeground(new awt.Color(this.MUTED));
				b.setCursor(awt.Cursor.getDefaultCursor());
			}
			b.addActionListener(this.wayPress(T, ways[k].key));
			col.add(b);
			col.add(sw.Box.createVerticalStrut(6));
			col.add(this.label("<html><table width=" + this.CHOICE_W + " cellpadding=0 cellspacing=0><tr><td>"
				+ this.escape(ways[k].note) + "</td></tr></table></html>", this.face(awt.Font.PLAIN, 12), this.SOFT));
			col.add(sw.Box.createVerticalGlue());
			grid.add(col);
			T.ways[ways[k].key] = b;
		}
		root.add(grid);
		root.add(sw.Box.createVerticalStrut(16));

		// The table: a row per channel, the reference's radio, x and y
		var card = new sw.JPanel(new awt.GridBagLayout());
		card.setBackground(new awt.Color(this.CARD));
		card.setBorder(sw.BorderFactory.createCompoundBorder(
			sw.BorderFactory.createLineBorder(new awt.Color(this.FRAME), 1),
			sw.BorderFactory.createEmptyBorder(10, 14, 12, 14)));
		card.setAlignmentX(0);
		var gc = new awt.GridBagConstraints();
		gc.insets = new awt.Insets(3, 0, 3, 14);
		gc.anchor = awt.GridBagConstraints.WEST;
		var heads = ["Channel", "Reference", "Shift x, px", "Shift y, px"];
		var fb = this.face(awt.Font.BOLD, 13), fp = this.face(awt.Font.PLAIN, 13);
		for (var h = 0; h < heads.length; h++) {
			gc.gridx = h; gc.gridy = 0;
			card.add(this.label(heads[h], fb, this.INK), gc);
		}
		var group = new sw.ButtonGroup();
		for (var r = 0; r < n; r++) {
			gc.gridy = r + 1;
			gc.gridx = 0;
			card.add(this.label(this.escapeless(this.str(spec.names[r])), fp, this.INK), gc);
			gc.gridx = 1;
			var rb = new sw.JRadioButton("");
			rb.setOpaque(false);
			rb.setEnabled(false);
			rb.setSelected(r + 1 == T.ref);
			rb.addActionListener(this.refPress(T, r + 1));
			group.add(rb);
			card.add(rb, gc);
			T.radios.push(rb);
			var fx = new sw.JTextField(5), fy = new sw.JTextField(5);
			fx.setFont(fp); fy.setFont(fp);
			fx.setEnabled(false); fy.setEnabled(false);
			gc.gridx = 2; card.add(fx, gc);
			gc.gridx = 3; card.add(fy, gc);
			T.fx.push(fx); T.fy.push(fy);
		}
		card.setMaximumSize(new awt.Dimension(32767, card.getPreferredSize().height));
		root.add(card);
		root.add(sw.Box.createVerticalStrut(8));
		T.fromLabel = this.label("Choose where the offsets come from", this.face(awt.Font.PLAIN, 13), this.SOFT);
		root.add(T.fromLabel);
		T.refuseLabel = this.label(" ", this.face(awt.Font.BOLD, 13), this.RED);
		root.add(T.refuseLabel);
		if (this.str(spec.warn) != "") {
			root.add(sw.Box.createVerticalStrut(8));
			this.lines(root, spec.warn, this.face(awt.Font.BOLD, 13), this.AMBER);
		}
		root.add(sw.Box.createVerticalStrut(16));
		var row = new sw.JPanel(new awt.FlowLayout(awt.FlowLayout.LEFT, 0, 0));
		row.setBackground(bg);
		row.setAlignmentX(0);
		var ok = this.button("Continue", true);
		ok.addActionListener(new awt.event.ActionListener({ actionPerformed: function(e) { self.applyPress(T); } }));
		row.add(ok);
		row.add(sw.Box.createHorizontalStrut(12));
		var no = this.button("Cancel", false);
		no.addActionListener(this.press(T, "button=Cancel"));
		row.add(no);
		root.add(row);
		T.first = ok;
		T.focus = ok;
		return root;
	},

	// The last part of a folder's path, for a short line
	leaf: function(p) {
		var s = this.str(p).replace(/\\/g, "/").replace(/\/+$/, "");
		var at = s.lastIndexOf("/");
		return (at >= 0) ? s.substring(at + 1) : s;
	},

	// A refusal in red under the table, wrapped to the window's width so it is
	// read whole, the window a line taller where it needs one (it was packed
	// before any refusal). T.refused keeps the words as given
	refuse: function(T, words) {
		var t = this.str(words);
		T.refused = t;
		T.refuseLabel.setText(" ");
		if (t == "") return;
		var root = T.refuseLabel.getParent();
		var w = 0;
		if (root != null) {
			var ins = root.getInsets();
			w = Math.max(root.getWidth(), root.getPreferredSize().width) - ins.left - ins.right;
		}
		if (w > 0) T.refuseLabel.setText("<html><table width=" + (w | 0) + " cellpadding=0 cellspacing=0><tr><td>" + this.escape(t) + "</td></tr></table></html>");
		else T.refuseLabel.setText(this.escapeless(t));
		// Its size asked again now, on any thread: revalidate waits for the event thread
		T.refuseLabel.invalidate();
		if (root != null) root.invalidate();
		var f = T.frame;
		if (f != null && f.isDisplayable()) {
			var need = f.getPreferredSize().height;
			if (need > f.getHeight()) f.setSize(f.getWidth(), need);
			f.validate();
		}
	},

	// The table as the state stands: typed rows editable but the reference's,
	// held at 0, 0; loaded rows shown and fixed
	refreshTable: function(T) {
		for (var r = 0; r < T.n; r++) {
			var typed = (T.src == "typed");
			var isRef = (r + 1 == T.ref);
			T.radios[r].setEnabled(typed);
			T.radios[r].setSelected(isRef);
			T.fx[r].setEnabled(typed && !isRef);
			T.fy[r].setEnabled(typed && !isRef);
			if (typed && isRef) { T.fx[r].setText("0"); T.fy[r].setText("0"); }
		}
	},

	fill: function(T, ref, xs, ys) {
		T.ref = ref;
		for (var r = 0; r < T.n; r++) {
			T.fx[r].setText("" + xs[r]);
			T.fy[r].setText("" + ys[r]);
		}
	},

	wayPress: function(T, key) {
		var self = this;
		return new Packages.java.awt.event.ActionListener({ actionPerformed: function(e) { self.way(T, key, null); } });
	},

	// The bead calculation's words, the caller's where it gives them.
	beadsWords: function(spec) {
		var b = spec.beads ? spec.beads : {};
		return { label: this.str(b.label) != "" ? this.str(b.label) : "Calculate from bead images",
			note: this.str(b.note) != "" ? this.str(b.note) : "One offset per channel, measured on bead images",
			chosen: this.str(b.chosen) != "" ? this.str(b.chosen) : "The offsets are calculated from the bead images after Continue" };
	},

	// A way chosen. folder asks for the folder (or takes the one a test gives).
	// beads chooses the caller's bead calculation: the table emptied
	// and fixed, as nothing is calculated until Continue
	way: function(T, key, givenFolder) {
		var spec = T.spec;
		var what = this.str(spec.what);
		this.refuse(T, "");
		if (key == "beads") {
			for (var b = 0; b < T.n; b++) { T.fx[b].setText(""); T.fy[b].setText(""); }
			T.src = "beads";
			T.folder = "";
			T.sx = null;
			T.sy = null;
			T.fromLabel.setText(this.escapeless(this.beadsWords(spec).chosen));
			this.refreshTable(T);
			return;
		}
		if (key == "typed") {
			if (T.src != "typed") {
				for (var r = 0; r < T.n; r++) { T.fx[r].setText(""); T.fy[r].setText(""); }
			}
			T.src = "typed";
			T.fromLabel.setText("The reference stays at 0, 0");
			this.refreshTable(T);
			return;
		}
		if (key == "folder") {
			var dir = givenFolder;
			if (dir == null) {
				var got = new Packages.ij.io.DirectoryChooser("Choose a saved offsets folder").getDirectory();
				if (got == null || ("" + got) == "") return;
				dir = "" + got;
			}
			var P = this.loadParsed(dir, this.str(spec.details), this.str(spec.file), T.n, spec.w, spec.h, what, spec.sub, spec.savedBy);
			if (P.why != "") { this.refuse(T, P.why); return; }
			T.src = "folder";
			T.folder = this.slash(dir);
			T.sx = P.O.sx;
			T.sy = P.O.sy;
			this.fill(T, P.ref, P.O.x, P.O.y);
			T.fromLabel.setText(this.escapeless("From " + P.path));
			this.refreshTable(T);
			return;
		}
		if (key == "last") {
			var L = spec.last;
			var O = this.lastPicked(L, T.n, spec.w, spec.h, what, spec.sub);
			if (O.why != "") { this.refuse(T, O.why); return; }
			T.src = "last";
			T.folder = this.slash(L.from);
			T.sx = O.sx;
			T.sy = O.sy;
			this.fill(T, L.reference, O.x, O.y);
			T.fromLabel.setText(this.escapeless("Calculated " + this.str(L.when) + ", in " + this.str(L.from)));
			this.refreshTable(T);
		}
	},

	refPress: function(T, k) {
		var self = this;
		return new Packages.java.awt.event.ActionListener({ actionPerformed: function(e) {
			if (T.src != "typed") return;
			T.ref = k;
			self.refreshTable(T);
		} });
	},

	// Continue: refused in red until a way is chosen and every value meets
	// the rules; else the answer
	applyPress: function(T) {
		var spec = T.spec;
		if (T.src == "") { this.refuse(T, "Choose where the offsets come from first"); return; }
		// The bead calculation: the caller calculates once this answers
		if (T.src == "beads") { this.finish(T, "button=Continue\nsource=beads"); return; }
		var xs = [], ys = [];
		for (var r = 0; r < T.n; r++) {
			var tx = this.trim(T.fx[r].getText()), ty = this.trim(T.fy[r].getText());
			var who = this.str(spec.names[r]);
			if (tx == "" || ty == "") { this.refuse(T, "Enter x and y for " + who); return; }
			var ok = (spec.sub === true) ? (this.decimal(tx) && this.decimal(ty)) : (this.whole(tx) && this.whole(ty));
			if (!ok) { this.refuse(T, this.typedRefusal(who, spec.sub, spec.decimalName)); return; }
			xs.push(parseFloat(tx));
			ys.push(parseFloat(ty));
		}
		var why = this.check(T.n, spec.w, spec.h, T.ref, xs, ys, this.str(spec.what), spec.sub);
		if (why != "") { this.refuse(T, why); return; }
		// Typed in: Align to decimal's are their own medians, Align to integer's have none
		var sx = T.sx, sy = T.sy;
		if (T.src == "typed") {
			sx = []; sy = [];
			for (var k = 0; k < T.n; k++) {
				sx.push(spec.sub === true ? xs[k] : null);
				sy.push(spec.sub === true ? ys[k] : null);
			}
		}
		this.finish(T, "button=Continue\nsource=" + T.src + "\nfolder=" + T.folder + "\nreference=" + T.ref
			+ "\nx=" + xs.join(",") + "\ny=" + ys.join(",") + "\nsx=" + this.medians(sx) + "\nsy=" + this.medians(sy));
	},

	source: function(spec) {
		if (this.str(spec.scripted) != "") return this.str(spec.scripted);
		var self = this;
		return this.present(function() {
			var T = self.newState();
			var root = self.sourcePanel(spec, T);
			self.frameFor(T, spec.title, root);
			return T;
		});
	},

	// The window's content after one way is pressed, as a PNG, headless: how is
	// "", "typed", "last", or "folder " and the folder. The refusal it shows
	// comes back after "OK|", so a test reads the words the window gives
	sourcePicture: function(spec, path, how) {
		try {
			var T = this.newState();
			var root = this.sourcePanel(spec, T);
			var h = this.str(how);
			if (h == "typed" || h == "last" || h == "beads") this.way(T, h, null);
			if (h.indexOf("folder ") == 0) this.way(T, "folder", h.substring(7));
			var out = this.panelPicture(root, path);
			if (out != "OK") return out;
			return "OK|" + this.trim(T.refused);
		} catch (e) {
			return "ERROR|" + e;
		}
	}
};
