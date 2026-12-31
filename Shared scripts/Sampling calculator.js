// Copyright (C) 2026 University of Rochester
// Licensed under the GNU General Public License v3.0 or later; see LICENSE.txt.
//
// THE RESAMPLING CALCULATOR: a small dialog over the first
// window, opened from the button beside its Align to integer or Align to
// decimal choice, before any image is chosen, the first window staying up
// as it is. It says whether each channel
// is sampled finely enough for a sub-pixel shift to be faithful, with a short
// note on sampling. The operator types the values in, or presses Read image
// metadata and chooses one image, and the fields fill from what its file
// states (Image metadata.js, the same reader as the details verdict). It
// advises and never refuses: it sets nothing, and Align to decimal stays the
// operator's choice whatever it says.
//
// Loaded from the root the launcher passes and evaluated with one call
// appended: eval(fileText + "\nSamplingCalculator;"). The calls:
//
//   SamplingCalculator.show(spec)   the window, modal, waited on: "Close"
//                                   when it is closed ("HEADLESS" with no
//                                   screen, "ERROR|<why>" when it could not
//                                   be shown, for the caller to say).
//                                   Safe from the event thread (a
//                                   button of another window) and from a
//                                   program's own thread. With spec.owner,
//                                   a dialog over that window, modal to it
//                                   alone (the first window's button, which
//                                   leaves the first window up as it is)
//   SamplingCalculator.picture(spec, pngPath)   the window's content drawn
//                                   headless into a PNG: "OK" or
//                                   "FAILED|<why>"
//   SamplingCalculator.scripted(path, series, spec)   the fields a file
//                                   fills and the verdict, as text, with no
//                                   window (a harness's). spec is optional,
//                                   { root } or { metadataSource } as below
//
// THE SPEC, one JavaScript object literal:
//   title           the window's title, never repeated as a heading in it
//   root            the plugin's folder, for Shared scripts/Image metadata.js
//   metadataSource  optional: that script's text, evaluated in place of
//                   reading it (an ImageMetadata already evaluated is used
//                   when neither is given)
//   fields          optional: a filled form, the shape ImageMetadata.read
//                   answers ({ pixel, na, modality, names, emission,
//                   excitation, channels, conflicts, ... }). The picture's,
//                   and show's too (values a caller read itself)
//   read            optional: a file to read into the form instead. show
//                   reads it before the window is made, so the window opens
//                   filled (FluoroMAP's representative image)
//   series          the series to read, 0 without
//   owner           show only, optional: the window it opens over and is
//                   owned by
//
// OPENED FILLED FOR ANOTHER PROGRAM (FluoroMAP's Image alignment
// section), with read or fields, each optional:
//   channels        the file's channel numbers, from 1, in order, at most 7:
//                   only those rows are shown, each named by its number in the
//                   file ("Channel 3"), with that channel's wavelengths, type
//                   and conflicts. A row the channel count adds past them is
//                   numbered on from the largest. A number past the file's
//                   channels shows each value not stated
//   names           a name per row shown, in place of the file's (FluoroMAP's
//                   channel table). The type is then the file's light path,
//                   else what the name says, by the reader's rule
//   pixel           a pixel calibration in um, in place of the file's (the
//                   sheet's own), its conflicts dropped
//   pixelNote       the words beside it
//   integerName     the whole-pixel choice's name in About sampling, "Use
//                   <name>", in place of "Align to integer" (FluoroMAP's
//                   "Whole-pixel alignment"). With or without read or fields
// The window still advises and sets nothing, and Read image metadata reads
// another file whole, as without these. With none of them, the window is as
// it was
//
// The fields: Pixel calibration (um),
// Numerical aperture with its info line, Widefield, Confocal or Spinning disk
// as three buttons with none chosen until one is, a channel count from
// 1 to 7, and a row per channel: its name and the one wavelength the
// microscope uses, by the reader's SAMPLING_RULE: Emission (nm) with
// Widefield and Spinning disk, Excitation (nm) with Confocal, and with none a
// greyed Wavelength (nm) that takes nothing. Both are kept, so switching back shows
// what was typed or read before. Read image metadata and what it read sit under them, over
// Close. A field the file leaves out shows "not stated" in grey and stays
// editable, as every filled field does. The verdict follows every edit: a row
// per channel, its minimum sampling and actual sampling, Adequate sampling,
// sub-pixel allowed or Undersampled, whole-pixel recommended, or Not stated with
// what is
// missing. The Verdict column is as wide as its longest word on one line,
// and the Channel column narrower, a name longer than it whole in its tip.
// With nothing entered and no file read, a row's verdict is "-", as its
// other cells are. About sampling says what the numbers mean.
//
// EACH CHANNEL'S TYPE, since a brightfield channel is handled differently: a Type
// beside its name, Fluorescence or Brightfield, the channel screen's words.
// It is what the programs would call the channel: a file read gives the
// reader's answer, by the programs' own rule (Image metadata.js,
// BRIGHTFIELD), and a name typed in is read by the same name rule, until the
// operator chooses the type, which then stays until the next read. A
// brightfield channel is judged by the reader's brightfield rule: the
// wavelength of its light / (4 x NA) on every microscope, in the one
// wavelength field its microscope shows.
//
// A modal Swing dialog, drawn in Setup's materials (End of run.js's palette
// and button, as Offsets windows.js). ES5 for both engines (the Rhino 1.7.14
// and Nashorn intersection): var only, Packages.* names, object-literal
// adapters for interfaces, Color(int), and every drawString coordinate an int
// (x | 0). Pure ASCII.

var SamplingCalculator = {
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
	GREEN: 0x107C10,
	AMBER: 0x9D5D00,
	PICKED: 0xE5F1FB,

	// The most channel rows the window shows
	MAX: 7,
	MU: String.fromCharCode(0xB5),
	TIMES: String.fromCharCode(0xD7),
	DIVIDE: String.fromCharCode(0xF7),

	// ======================== the words ========================

	words: function(integerName) {
		var mu = this.MU, x = this.TIMES, d = this.DIVIDE;
		// The whole-pixel choice's name: the caller's (spec.integerName), else SHOC's
		var whole = this.str(integerName) != "" ? this.str(integerName) : "Align to integer";
		return {
			// Need-to-know only, short. No line at the top: the button that opened the
			// window says what it is, and the fields say what goes in them
			read: "Read image metadata",
			none: "No image read",
			pixel: "Pixel calibration (" + mu + "m)",
			na: "Numerical aperture",
			naInfo: "The number after the slash, as in 40x/1.30",
			microscope: "Microscope",
			// The buttons, the reader's MICROSCOPES (Image metadata.js) in its
			// order, so a type read from a file picks its button
			microscopes: ["Widefield", "Confocal", "Spinning disk"],
			channels: "Channels",
			heads: ["Channel", "Name", "Type"],
			// The channel screen's words for a channel's type
			types: ["Fluorescence", "Brightfield"],
			typeHand: "Chosen here",
			typeName: "Brightfield: its name, ",
			typeNone: "Fluorescence: nothing says brightfield",
			// The wavelength column's head, by the microscope chosen
			emission: "Emission (nm)",
			excitation: "Excitation (nm)",
			wavelength: "Wavelength (nm)",
			judge: "Check the channels you will move. The reference never moves",
			// The verdict's words, the reader's own (Image metadata.js verdict())
			fine: "Adequate sampling, sub-pixel allowed",
			coarse: "Undersampled, whole-pixel recommended",
			vheads: ["Channel", "Minimum sampling (" + mu + "m)", "Actual sampling (" + mu + "m)", "Verdict"],
			aboutHead: "About sampling",
			about: [
				"A decimal shift has to make up values between pixels. It can do that faithfully only when the pixels are small enough to hold the finest detail the objective resolves",
				"The Nyquist criterion sets that size: at least two pixels across the finest resolvable detail",
				"Minimum sampling is the largest pixel that still meets it. Widefield: emission " + d + " (4 " + x + " NA). Confocal: excitation " + d + " (8 " + x + " NA), since the scanned spot resolves finer detail",
				"Spinning disk and light sheet: emission " + d + " (4 " + x + " NA), as widefield",
				"When actual sampling is larger than the minimum, the image is undersampled. Use " + whole,
				"Meeting Nyquist is necessary, not sufficient. Resampling still smooths noise, so intensities are no longer raw",
				"Brightfield: the wavelength of its light " + d + " (4 " + x + " NA), since transmitted light passes no pinhole. White light: 400 nm, its shortest. Confocal: the laser line. A brightfield channel moves only with a time series' drift"
			],
			empty: "-",
			close: "Close",
			notStated: "not stated"
		};
	},

	// ======================== small parts ========================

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
	// A line as a label shows it: plain text, never read as HTML
	escapeless: function(s) { return (this.str(s).toLowerCase().indexOf("<html>") == 0) ? " " + s : this.str(s); },
	label: function(text, font, color) {
		var l = new Packages.javax.swing.JLabel(text == "" ? " " : this.escapeless(text));
		l.setFont(font);
		l.setForeground(new Packages.java.awt.Color(color));
		l.setAlignmentX(0);
		return l;
	},
	// Text wrapped to a width, in a label. The text is escaped, so only this
	// table is read as HTML
	wrapped: function(text, width, font, color) {
		var l = this.label(" ", font, color);
		l.setText("<html><table width=" + width + " cellpadding=0 cellspacing=0><tr><td>" + this.escape(text)
			+ "</td></tr></table></html>");
		return l;
	},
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
			sw.BorderFactory.createEmptyBorder(9, 18, 9, 18)));
		b.setOpaque(true);
		b.setFocusPainted(false);
		b.setCursor(awt.Cursor.getPredefinedCursor(awt.Cursor.HAND_CURSOR));
		return b;
	},
	// A select-one button, pale blue with a blue edge when chosen
	pick: function(b, chosen) {
		var awt = Packages.java.awt;
		var sw = Packages.javax.swing;
		b.setBackground(new awt.Color(chosen ? this.PICKED : this.GREY));
		b.setBorder(sw.BorderFactory.createCompoundBorder(
			sw.BorderFactory.createLineBorder(new awt.Color(chosen ? this.BLUE : this.EDGE), chosen ? 2 : 1),
			sw.BorderFactory.createEmptyBorder(chosen ? 5 : 6, chosen ? 15 : 16, chosen ? 5 : 6, chosen ? 15 : 16)));
	},
	card: function() {
		var awt = Packages.java.awt;
		var sw = Packages.javax.swing;
		var c = new sw.JPanel(new awt.GridBagLayout());
		c.setBackground(new awt.Color(this.CARD));
		c.setBorder(sw.BorderFactory.createCompoundBorder(
			sw.BorderFactory.createLineBorder(new awt.Color(this.FRAME), 1),
			sw.BorderFactory.createEmptyBorder(10, 14, 12, 14)));
		c.setAlignmentX(0);
		c.setAlignmentY(0);
		return c;
	},
	gc: function(x, y, w) {
		var awt = Packages.java.awt;
		var g = new awt.GridBagConstraints();
		g.gridx = x;
		g.gridy = y;
		g.gridwidth = w ? w : 1;
		g.anchor = awt.GridBagConstraints.WEST;
		g.insets = new awt.Insets(3, 0, 3, 12);
		return g;
	},
	fixed: function(c, w) {
		var d = c.getPreferredSize();
		c.setPreferredSize(new Packages.java.awt.Dimension(w | 0, d.height | 0));
		c.setMinimumSize(new Packages.java.awt.Dimension(w | 0, d.height | 0));
		return c;
	},
	fmt: function(x, sig) {
		if (x === null || x === undefined || isNaN(x) || !isFinite(x)) return "";
		if (x === 0) return "0";
		// Half up on the shortest decimal, the text String gives in either engine,
		// never toExponential's own rounding: Rhino rounds the stored binary value
		// and Nashorn the shortest decimal, so 0.08625 at three digits showed
		// 0.0862 in one and 0.0863 in the other. This is Nashorn's, Fiji's
		var s = String(Math.abs(x)), e = 0, at = s.indexOf("e");
		if (at >= 0) {
			e = parseInt(s.substring(at + 1), 10);
			s = s.substring(0, at);
		}
		var dot = s.indexOf(".");
		if (dot < 0) dot = s.length;
		var all = s.replace(".", ""), lead = 0;
		while (lead < all.length - 1 && all.charAt(lead) == "0") lead++;
		e += dot - 1 - lead;
		var digits = all.substring(lead);
		if (digits.length > sig) {
			var up = digits.charAt(sig) >= "5";
			digits = digits.substring(0, sig);
			if (up) {
				var k = sig - 1;
				while (k >= 0 && digits.charAt(k) == "9") k--;
				if (k < 0) {
					digits = "1";
					e++;
				} else digits = digits.substring(0, k) + String.fromCharCode(digits.charCodeAt(k) + 1);
			}
		}
		while (digits.length < sig) digits += "0";
		var out;
		if (e >= 0) {
			while (digits.length < e + 1) digits += "0";
			var ip = digits.substring(0, e + 1), fp = digits.substring(e + 1);
			while (fp.length > 0 && fp.charAt(fp.length - 1) == "0") fp = fp.substring(0, fp.length - 1);
			out = fp.length > 0 ? ip + "." + fp : ip;
		} else {
			var z = "";
			for (var i = 1; i < -e; i++) z += "0";
			var f = digits;
			while (f.length > 0 && f.charAt(f.length - 1) == "0") f = f.substring(0, f.length - 1);
			out = "0." + z + f;
		}
		return (x < 0 ? "-" : "") + out;
	},
	leaf: function(p) {
		var s = this.str(p).replace(/\\/g, "/");
		var at = s.lastIndexOf("/");
		return at >= 0 ? s.substring(at + 1) : s;
	},

	// The reader: the given text, one already evaluated, or the root's file
	IM: null,
	metadata: function(spec) {
		if (spec && spec.metadataSource) return eval("" + spec.metadataSource + "\nImageMetadata;");
		if (this.IM !== null) return this.IM;
		if (typeof ImageMetadata !== "undefined" && ImageMetadata !== null) return ImageMetadata;
		var root = this.str(spec ? spec.root : "").replace(/\\/g, "/");
		if (root != "" && root.charAt(root.length - 1) != "/") root += "/";
		var f = new Packages.java.io.File(root + "Shared scripts/Image metadata.js");
		var text = "" + new Packages.java.lang.String(Packages.java.nio.file.Files.readAllBytes(f.toPath()), "UTF-8");
		this.IM = eval(text + "\nImageMetadata;");
		return this.IM;
	},

	// A typed number: a positive number, null for nothing usable
	numberOf: function(field) {
		var s = this.trim(field.getText()).replace(",", ".");
		if (!/^\+?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][-+]?[0-9]+)?$/.test(s)) return null;
		var x = Number(s);
		return (isNaN(x) || x <= 0) ? null : x;
	},

	// OPENED FILLED FOR ANOTHER PROGRAM: what a read gives, cut to
	// spec.channels, named by spec.names and with spec.pixel in place of the
	// file's. M itself when the spec gives none of them, or the read failed
	given: function(spec, M) {
		if (!spec || !M || M.ok === false) return M;
		var nums = (spec.channels instanceof Array || (spec.channels && spec.channels.length !== undefined)) ? spec.channels : null;
		var names = (spec.names && spec.names.length !== undefined) ? spec.names : null;
		var px = (spec.pixel !== undefined && spec.pixel !== null && Number(spec.pixel) > 0) ? Number(spec.pixel) : null;
		if (nums === null && names === null && px === null) return M;
		var out = {};
		for (var k in M) out[k] = M[k];
		var pick = [];
		if (nums !== null) {
			for (var p = 0; p < nums.length && pick.length < this.MAX; p++) {
				var n = parseInt(nums[p], 10);
				if (!isNaN(n) && n >= 1) pick.push(n);
			}
		} else {
			for (var a = 1; a <= Math.max(1, M.channels | 0); a++) pick.push(a);
		}
		var none = { value: null, note: this.words().notStated };
		var at = function(list, c) { return (list && c < list.length) ? list[c] : null; };
		out.channels = pick.length;
		out.numbers = nums !== null ? pick : null;
		out.names = [];
		out.emission = [];
		out.excitation = [];
		out.bright = [];
		for (var r = 0; r < pick.length; r++) {
			var c = pick[r] - 1;
			var name = (names !== null && r < names.length) ? names[r] : at(M.names, c);
			out.names.push(name === undefined ? null : name);
			out.emission.push(at(M.emission, c) || none);
			out.excitation.push(at(M.excitation, c) || none);
			var bt = at(M.bright, c);
			// A name given in place of the file's: the file's light path alone
			// says brightfield, and the given name is read by the name rule
			if (names !== null && bt !== null) bt = { value: bt.light === true, light: bt.light === true, note: bt.light === true ? bt.note : "" };
			out.bright.push(bt || { value: false, light: false, note: "" });
		}
		var kept = [];
		var C = M.conflicts ? M.conflicts : [];
		for (var q = 0; q < C.length; q++) {
			var w = this.str(C[q]);
			var m = /^Channel ([0-9]+) /.exec(w);
			if (m !== null && nums !== null) {
				var shown = false;
				for (var s = 0; s < pick.length; s++) if (pick[s] == parseInt(m[1], 10)) shown = true;
				if (!shown) continue;
			}
			if (px !== null && w.indexOf("Pixel calibration") == 0) continue;
			kept.push(w);
		}
		out.conflicts = kept;
		if (px !== null) out.pixel = { value: px, note: this.str(spec.pixelNote) };
		return out;
	},
	// Row r's number: the file's, as given, else r + 1. A row past
	// the given ones is numbered on from the largest
	rowNumber: function(T, r) {
		if (!T.numbers || T.numbers.length == 0) return r + 1;
		if (r < T.numbers.length) return T.numbers[r];
		var top = 0;
		for (var i = 0; i < T.numbers.length; i++) top = Math.max(top, T.numbers[i]);
		return top + (r - T.numbers.length + 1);
	},

	// A text field that shows "not stated" in grey while it is empty and the
	// file left it out (T.unstated[id]), painted by its border so the field
	// stays an ordinary, editable field
	field: function(T, id, cols) {
		var self = this;
		var awt = Packages.java.awt;
		var sw = Packages.javax.swing;
		var f = new sw.JTextField(cols);
		f.setFont(this.face(awt.Font.PLAIN, 13));
		var inner = f.getBorder();
		var ghost = this.words().notStated;
		f.setBorder(new Packages.javax.swing.border.Border({
			paintBorder: function(c, g, x, y, w, h) {
				if (inner != null) inner.paintBorder(c, g, x, y, w, h);
				if (T.unstated[id] !== true) return;
				if (("" + c.getText()).length > 0) return;
				var ins = inner != null ? inner.getBorderInsets(c) : new awt.Insets(2, 4, 2, 4);
				g.setColor(new awt.Color(self.MUTED));
				// deriveFont(int, float): Rhino reads a lone number as deriveFont(float), a size
				g.setFont(c.getFont().deriveFont(awt.Font.ITALIC, c.getFont().getSize2D()));
				var fm = g.getFontMetrics();
				var by = y + Math.floor((h - fm.getHeight()) / 2) + fm.getAscent();
				g.drawString(ghost, (x + ins.left + 2) | 0, by | 0);
			},
			getBorderInsets: function(c) { return inner != null ? inner.getBorderInsets(c) : new awt.Insets(2, 4, 2, 4); },
			isBorderOpaque: function() { return inner != null ? inner.isBorderOpaque() : false; }
		}));
		f.getDocument().addDocumentListener(new Packages.javax.swing.event.DocumentListener({
			insertUpdate: function(e) { self.edited(T, f); },
			removeUpdate: function(e) { self.edited(T, f); },
			changedUpdate: function(e) { self.edited(T, f); }
		}));
		return f;
	},
	edited: function(T, f) {
		f.repaint();
		if (T.ready) {
			this.autoType(T);
			this.refresh(T);
		}
	},

	// EACH CHANNEL'S TYPE. A row's type is the operator's choice once
	// made, else what its light path read from a file says, else what its
	// name says, by the reader's name rule
	setType: function(T, r, bright, tip) {
		T.settingType = true;
		try {
			var want = bright ? 1 : 0;
			if (T.rows[r].type.getSelectedIndex() != want) T.rows[r].type.setSelectedIndex(want);
		} finally {
			T.settingType = false;
		}
		T.rows[r].type.setToolTipText(tip ? this.escapeless(tip) : null);
	},
	autoType: function(T) {
		if (T.IM === null || typeof T.IM.brightName !== "function") return;
		var W = this.words();
		for (var r = 0; r < this.MAX; r++) {
			if (T.handType[r] === true) continue;
			var nm = this.trim(T.rows[r].name.getText());
			if (T.lightBright[r] === true) this.setType(T, r, true, T.typeNote[r]);
			else if (T.IM.brightName(nm)) this.setType(T, r, true, W.typeName + nm);
			else this.setType(T, r, false, W.typeNone);
		}
	},
	typePress: function(T, r) {
		var self = this;
		return new Packages.java.awt.event.ActionListener({ actionPerformed: function(e) {
			if (T.settingType) return;
			T.handType[r] = true;
			T.rows[r].type.setToolTipText(self.words().typeHand);
			if (T.ready) self.refresh(T);
		} });
	},

	// ======================== the window's content ========================

	// The content and its state, built without a window, so a picture of it
	// can be drawn headless
	build: function(spec, IM) {
		var self = this;
		var awt = Packages.java.awt;
		var sw = Packages.javax.swing;
		var W = this.words(spec ? spec.integerName : null);
		var T = { spec: spec, unstated: {}, mode: null, count: 1, rows: [], vrows: [], ready: false, IM: null, readWhy: "",
			handType: [], lightBright: [], typeNote: [], settingType: false };
		try { T.IM = IM ? IM : this.metadata(spec); } catch (e) { T.IM = null; T.readWhy = "Image metadata.js could not be loaded, " + e; }
		var bg = new awt.Color(this.BG);
		var fb = this.face(awt.Font.BOLD, 13), fp = this.face(awt.Font.PLAIN, 13), fs = this.face(awt.Font.PLAIN, 12);
		var root = new sw.JPanel();
		root.setLayout(new sw.BoxLayout(root, sw.BoxLayout.Y_AXIS));
		root.setBackground(bg);
		root.setBorder(sw.BorderFactory.createEmptyBorder(18, 20, 18, 20));
		// No heading and no line at the top: the title bar names the window,
		// and the fields open it

		// Read image metadata, and what it read: built here, placed under the
		// fields and the verdict, over Close
		var readRow = new sw.JPanel(new awt.FlowLayout(awt.FlowLayout.LEFT, 0, 0));
		readRow.setBackground(bg);
		readRow.setAlignmentX(0);
		T.readButton = this.button(W.read, false);
		T.readButton.setFont(this.face(awt.Font.BOLD, 13));
		T.readButton.addActionListener(new awt.event.ActionListener({ actionPerformed: function(e) { self.readPress(T); } }));
		readRow.add(T.readButton);
		readRow.add(sw.Box.createHorizontalStrut(12));
		T.status = this.label(W.none, fp, this.SOFT);
		readRow.add(T.status);
		readRow.setMaximumSize(new awt.Dimension(32767, readRow.getPreferredSize().height));
		T.series = this.label(" ", fs, this.SOFT);

		// Two columns: the fields, and the verdict over About sampling
		var cols = new sw.JPanel();
		cols.setLayout(new sw.BoxLayout(cols, sw.BoxLayout.X_AXIS));
		cols.setBackground(bg);
		cols.setAlignmentX(0);

		var left = this.card();
		var y = 0;
		left.add(this.label(W.pixel, fb, this.INK), this.gc(0, y));
		T.px = this.field(T, "px", 8);
		left.add(T.px, this.gc(1, y));
		T.pxFrom = this.fixed(this.label(" ", fs, this.SOFT), 230);
		left.add(T.pxFrom, this.gc(2, y, 3));
		y++;
		left.add(this.label(W.na, fb, this.INK), this.gc(0, y));
		T.na = this.field(T, "na", 8);
		left.add(T.na, this.gc(1, y));
		T.naFrom = this.fixed(this.label(" ", fs, this.SOFT), 230);
		left.add(T.naFrom, this.gc(2, y, 3));
		y++;
		left.add(this.label(W.naInfo, fs, this.SOFT), this.gc(0, y, 5));
		y++;
		left.add(this.label(W.microscope, fb, this.INK), this.gc(0, y));
		var modes = new sw.JPanel(new awt.FlowLayout(awt.FlowLayout.LEFT, 0, 0));
		modes.setOpaque(false);
		T.modeButtons = {};
		var names = W.microscopes;
		for (var m = 0; m < names.length; m++) {
			var b = this.button(names[m], false);
			b.setFont(this.face(awt.Font.BOLD, 13));
			this.pick(b, false);
			b.addActionListener(this.modePress(T, names[m]));
			if (m > 0) modes.add(sw.Box.createHorizontalStrut(8));
			modes.add(b);
			T.modeButtons[names[m]] = b;
		}
		// Over the name, type and wavelength columns, so the type sits close
		// beside the name
		left.add(modes, this.gc(1, y, 3));
		T.modeFrom = this.fixed(this.label(" ", fs, this.SOFT), 150);
		left.add(T.modeFrom, this.gc(4, y));
		y++;
		left.add(this.label(W.channels, fb, this.INK), this.gc(0, y));
		T.countBox = new sw.JComboBox();
		for (var k = 1; k <= this.MAX; k++) T.countBox.addItem("" + k);
		T.countBox.setFont(fp);
		T.countBox.addActionListener(new awt.event.ActionListener({ actionPerformed: function(e) {
			self.setCount(T, T.countBox.getSelectedIndex() + 1, true);
		} }));
		left.add(T.countBox, this.gc(1, y));
		y++;
		var sep = new sw.JSeparator();
		var gs = this.gc(0, y, 5);
		gs.fill = awt.GridBagConstraints.HORIZONTAL;
		gs.insets = new awt.Insets(6, 0, 4, 0);
		left.add(sep, gs);
		y++;
		for (var h = 0; h < W.heads.length; h++) left.add(this.label(W.heads[h], fb, this.INK), this.gc(h, y));
		// The wavelength's head, as wide as its widest words, so the column
		// keeps its width as the microscope changes
		T.waveHead = this.label(W.wavelength, fb, this.MUTED);
		var waveW = 0;
		var waves = [W.emission, W.excitation, W.wavelength];
		for (var wv = 0; wv < waves.length; wv++) waveW = Math.max(waveW, this.label(waves[wv], fb, this.INK).getPreferredSize().width);
		this.fixed(T.waveHead, waveW + 2);
		left.add(T.waveHead, this.gc(3, y));
		y++;
		// Each row's emission and excitation share one cell, the one the
		// microscope uses shown (showWave), and with neither a greyed field.
		// Its type beside its name
		for (var r = 0; r < this.MAX; r++) {
			var row = { label: this.label("Channel " + (r + 1), fp, this.INK) };
			row.name = this.field(T, "name" + r, 11);
			row.type = new sw.JComboBox();
			for (var ty = 0; ty < W.types.length; ty++) row.type.addItem(W.types[ty]);
			row.type.setFont(fp);
			row.type.addActionListener(this.typePress(T, r));
			row.em = this.field(T, "em" + r, 6);
			row.ex = this.field(T, "ex" + r, 6);
			row.none = new sw.JTextField(6);
			row.none.setFont(fp);
			row.none.setEnabled(false);
			row.none.setFocusable(false);
			left.add(row.label, this.gc(0, y));
			left.add(row.name, this.gc(1, y));
			left.add(row.type, this.gc(2, y));
			left.add(row.em, this.gc(3, y));
			left.add(row.ex, this.gc(3, y));
			left.add(row.none, this.gc(3, y));
			T.rows.push(row);
			y++;
		}
		T.conflicts = new sw.JPanel();
		T.conflicts.setLayout(new sw.BoxLayout(T.conflicts, sw.BoxLayout.Y_AXIS));
		T.conflicts.setOpaque(false);
		left.add(T.conflicts, this.gc(0, y, 5));
		var glue = this.gc(0, y + 1, 5);
		glue.weighty = 1;
		left.add(sw.Box.createVerticalGlue(), glue);
		cols.add(left);
		cols.add(sw.Box.createHorizontalStrut(16));

		var right = new sw.JPanel();
		right.setLayout(new sw.BoxLayout(right, sw.BoxLayout.Y_AXIS));
		right.setBackground(bg);
		right.setAlignmentY(0);
		right.add(this.label(W.judge, fb, this.INK));
		right.add(sw.Box.createVerticalStrut(6));
		var vc = this.card();
		var widths = [90, 160, 145, 250];
		var heads = [];
		for (var hw = 0; hw < W.vheads.length; hw++) {
			heads.push(this.label(W.vheads[hw], fb, this.INK));
			widths[hw] = Math.max(widths[hw], heads[hw].getPreferredSize().width + 4);
		}
		// Each verdict on one line: the column as wide as
		// the longer word in the verdict's bold
		var vw = [W.fine, W.coarse];
		for (var vi = 0; vi < vw.length; vi++) widths[3] = Math.max(widths[3], this.label(vw[vi], fb, this.INK).getPreferredSize().width + 16);
		T.verdictWidth = widths[3] - 6;
		for (var vh = 0; vh < W.vheads.length; vh++) vc.add(this.fixed(heads[vh], widths[vh]), this.gc(vh, 0));
		for (var v = 0; v < this.MAX; v++) {
			var vr = { name: this.fixed(this.label(" ", fp, this.INK), widths[0]), need: this.fixed(this.label(" ", fp, this.INK), widths[1]),
				img: this.fixed(this.label(" ", fp, this.INK), widths[2]), verdict: this.wrapped(" ", T.verdictWidth, fb, this.INK) };
			vc.add(vr.name, this.gc(0, v + 1));
			vc.add(vr.need, this.gc(1, v + 1));
			vc.add(vr.img, this.gc(2, v + 1));
			vc.add(vr.verdict, this.gc(3, v + 1));
			T.vrows.push(vr);
		}
		vc.setMaximumSize(new awt.Dimension(32767, 32767));
		right.add(vc);
		right.add(sw.Box.createVerticalStrut(12));
		right.add(this.label(W.aboutHead, fb, this.INK));
		right.add(sw.Box.createVerticalStrut(4));
		// As wide as the verdict's columns, so its lines end where the card does
		var aboutW = widths[0] + widths[1] + widths[2] + widths[3] + 3 * 12;
		for (var q = 0; q < W.about.length; q++) {
			right.add(this.wrapped(W.about[q], aboutW, fs, this.SOFT));
			right.add(sw.Box.createVerticalStrut(4));
		}
		right.add(sw.Box.createVerticalGlue());
		cols.add(right);
		root.add(cols);

		root.add(sw.Box.createVerticalStrut(12));
		root.add(readRow);
		root.add(T.series);
		root.add(sw.Box.createVerticalStrut(12));
		var bottom = new sw.JPanel(new awt.FlowLayout(awt.FlowLayout.LEFT, 0, 0));
		bottom.setBackground(bg);
		bottom.setAlignmentX(0);
		T.close = this.button(W.close, true);
		T.close.addActionListener(new awt.event.ActionListener({ actionPerformed: function(e) { self.closePress(T); } }));
		bottom.add(T.close);
		bottom.setMaximumSize(new awt.Dimension(32767, bottom.getPreferredSize().height));
		root.add(bottom);
		T.root = root;
		this.setCount(T, 1, false);
		this.setMode(T, null);
		this.autoType(T);
		if (T.IM === null) T.status.setText(this.escapeless(T.readWhy));
		T.ready = true;
		this.refresh(T);
		return T;
	},

	modePress: function(T, mode) {
		var self = this;
		return new Packages.java.awt.event.ActionListener({ actionPerformed: function(e) {
			T.unstated.mode = false;
			T.modeFrom.setText(" ");
			self.setMode(T, mode);
			self.refresh(T);
		} });
	},
	setMode: function(T, mode) {
		var W = this.words();
		T.mode = null;
		for (var m = 0; m < W.microscopes.length; m++) if (mode !== null && mode !== undefined && "" + mode == W.microscopes[m]) T.mode = W.microscopes[m];
		for (var b = 0; b < W.microscopes.length; b++) this.pick(T.modeButtons[W.microscopes[b]], T.mode == W.microscopes[b]);
		var wave = this.waveOf(T);
		T.waveHead.setText(wave == "excitation" ? W.excitation : (wave == "emission" ? W.emission : W.wavelength));
		T.waveHead.setForeground(new Packages.java.awt.Color(wave === null ? this.MUTED : this.INK));
		for (var r = 0; r < T.rows.length; r++) this.showWave(T, r);
	},
	// The wavelength the chosen microscope takes, "emission" or "excitation",
	// by the reader's SAMPLING_RULE (the one place a rule is set), or null
	waveOf: function(T) {
		if (T.mode === null || T.IM === null) return null;
		var rule = T.IM.samplingRule(T.mode);
		return rule === null ? null : "" + rule.wave;
	},
	// Row r's one wavelength field: emission with Widefield and Spinning disk,
	// excitation with Confocal, a greyed one with none. The other keeps its
	// value
	showWave: function(T, r) {
		var on = r < T.count;
		var row = T.rows[r];
		var wave = this.waveOf(T);
		row.em.setVisible(on && wave == "emission");
		row.ex.setVisible(on && wave == "excitation");
		row.none.setVisible(on && wave === null);
	},
	setCount: function(T, n, repack) {
		n = Math.max(1, Math.min(this.MAX, n | 0));
		T.count = n;
		if (T.countBox.getSelectedIndex() != n - 1) T.countBox.setSelectedIndex(n - 1);
		for (var r = 0; r < T.rows.length; r++) {
			var on = r < n;
			T.rows[r].label.setVisible(on);
			T.rows[r].name.setVisible(on);
			T.rows[r].type.setVisible(on);
			this.showWave(T, r);
			T.vrows[r].name.setVisible(on);
			T.vrows[r].need.setVisible(on);
			T.vrows[r].img.setVisible(on);
			T.vrows[r].verdict.setVisible(on);
		}
		if (T.ready) this.refresh(T);
		if (repack) this.repack(T);
	},
	repack: function(T) {
		T.root.revalidate();
		var w = Packages.javax.swing.SwingUtilities.getWindowAncestor(T.root);
		if (w != null) w.pack();
	},

	// THE VERDICT, from the fields as they stand
	refresh: function(T) {
		if (T.IM === null) return;
		var W = this.words();
		var px = this.numberOf(T.px), na = this.numberOf(T.na);
		var wl = [];
		var wave = this.waveOf(T);
		var bl = [];
		for (var r = 0; r < T.count; r++) {
			wl.push(this.numberOf(wave == "excitation" ? T.rows[r].ex : T.rows[r].em));
			bl.push(T.rows[r].type.getSelectedIndex() == 1);
		}
		var V = T.IM.verdict(px, na, T.mode, wl, bl);
		// Nothing entered for a row and no file read: its verdict is the empty
		// mark its other cells show, not what is missing
		var any = px !== null || na !== null || T.mode !== null || T.read === true;
		var awt = Packages.java.awt;
		for (var k = 0; k < T.count; k++) {
			var vr = T.vrows[k];
			var nm = this.trim(T.rows[k].name.getText());
			var whole = this.rowNumber(T, k) + (nm != "" ? " " + nm : "");
			vr.name.setText(this.escapeless(whole));
			vr.name.setToolTipText(nm != "" ? this.escapeless(whole) : null);
			vr.need.setText(V[k].needed === null ? W.empty : this.fmt(V[k].needed, 3));
			vr.img.setText(px === null ? W.empty : this.fmt(px, 3));
			if (!any && wl[k] === null) {
				vr.verdict.setText(W.empty);
				vr.verdict.setFont(this.face(awt.Font.PLAIN, 13));
				vr.verdict.setForeground(new awt.Color(this.INK));
				vr.verdict.setToolTipText(null);
				continue;
			}
			vr.verdict.setFont(this.face(awt.Font.BOLD, 13));
			var word = V[k].verdict, color = this.INK;
			if (word == W.fine) color = this.GREEN;
			else if (word == W.coarse) color = this.RED;
			else {
				color = this.AMBER;
				var why = this.str(V[k].why);
				word = word + ", " + why.charAt(0).toLowerCase() + why.substring(1);
			}
			vr.verdict.setText("<html><table width=" + T.verdictWidth + " cellpadding=0 cellspacing=0><tr><td>" + this.escape(word)
				+ "</td></tr></table></html>");
			vr.verdict.setForeground(new Packages.java.awt.Color(color));
			vr.verdict.setToolTipText(this.escapeless(V[k].why));
		}
	},

	// ======================== reading a file ========================

	readPress: function(T) {
		var self = this;
		if (T.IM === null) { T.status.setText(this.escapeless(T.readWhy)); return; }
		var od = new Packages.ij.io.OpenDialog("Choose one image");
		var name = od.getFileName();
		if (name == null) return;
		var path = this.str(od.getDirectory()) + name;
		T.status.setText(this.escapeless("Reading " + name));
		T.readButton.setEnabled(false);
		var sw = Packages.javax.swing;
		new Packages.java.lang.Thread(new Packages.java.lang.Runnable({ run: function() {
			var M = null;
			try { M = T.IM.read(path, 0); } catch (e) { M = { ok: false, why: "" + e }; }
			sw.SwingUtilities.invokeLater(new Packages.java.lang.Runnable({ run: function() {
				try { self.fill(T, M); } catch (e2) { T.status.setText(self.escapeless("Could not show what was read: " + e2)); }
				T.readButton.setEnabled(true);
				self.repack(T);
			} }));
		} })).start();
	},

	// The form filled from a read (ImageMetadata.read's answer). What the file
	// leaves out is emptied and shows "not stated"
	fill: function(T, M) {
		var W = this.words();
		var self = this;
		T.ready = false;
		T.conflicts.removeAll();
		if (!M || M.ok === false) {
			T.status.setText(this.escapeless("Could not read " + this.leaf(M && M.file ? M.file : "the file") + ": " + this.str(M ? M.why : "")));
			T.series.setText(" ");
			T.ready = true;
			this.refresh(T);
			return;
		}
		T.unstated = {};
		T.read = true;
		T.handType = [];
		T.lightBright = [];
		T.typeNote = [];
		var put = function(f, id, v, sig, note) {
			if (v === null || v === undefined || v === "") {
				f.setText("");
				T.unstated[id] = true;
			} else f.setText(typeof v === "number" ? self.fmt(v, sig) : self.escapeless("" + v));
			f.setToolTipText(note ? self.escapeless(note) : null);
		};
		put(T.px, "px", M.pixel ? M.pixel.value : null, 6, M.pixel ? M.pixel.note : "");
		put(T.na, "na", M.na ? M.na.value : null, 4, M.na ? M.na.note : "");
		T.pxFrom.setText(this.short(M.pixel ? M.pixel.note : ""));
		T.pxFrom.setToolTipText(M.pixel ? this.escapeless(M.pixel.note) : null);
		T.naFrom.setText(this.short(M.na ? M.na.note : ""));
		T.naFrom.setToolTipText(M.na ? this.escapeless(M.na.note) : null);
		var mode = M.modality ? M.modality.value : null;
		this.setMode(T, mode);
		T.unstated.mode = (mode === null);
		T.modeFrom.setText(mode === null ? W.notStated : " ");
		T.modeFrom.setForeground(new Packages.java.awt.Color(this.MUTED));
		T.modeFrom.setToolTipText(M.modality ? this.escapeless(M.modality.note) : null);
		var n = Math.max(1, M.channels | 0);
		// The rows' numbers: the file's as given, else 1 to 7, as a
		// read of a whole file has them
		T.numbers = (M.numbers && M.numbers.length > 0) ? M.numbers : null;
		for (var rn = 0; rn < this.MAX; rn++) T.rows[rn].label.setText("Channel " + this.rowNumber(T, rn));
		this.setCount(T, n, false);
		for (var c = 0; c < this.MAX; c++) {
			var row = T.rows[c];
			if (c >= n) {
				row.name.setText(""); row.em.setText(""); row.ex.setText("");
				continue;
			}
			put(row.name, "name" + c, M.names && c < M.names.length ? M.names[c] : null, 0, "");
			var em = M.emission && c < M.emission.length ? M.emission[c] : null;
			var ex = M.excitation && c < M.excitation.length ? M.excitation[c] : null;
			put(row.em, "em" + c, em ? em.value : null, 6, em ? em.note : "");
			put(row.ex, "ex" + c, ex ? ex.value : null, 6, ex ? ex.note : "");
			// Its type, the reader's answer: its light path kept apart
			// from the name shown, so an edited name is read again
			var bt = M.bright && c < M.bright.length ? M.bright[c] : null;
			var shownName = M.names && c < M.names.length ? M.names[c] : null;
			T.lightBright[c] = bt !== null && bt.value === true && !(T.IM !== null && T.IM.brightName(shownName));
			T.typeNote[c] = bt !== null ? this.str(bt.note) : "";
		}
		this.autoType(T);
		var conflicts = M.conflicts ? M.conflicts : [];
		for (var k = 0; k < conflicts.length; k++) {
			T.conflicts.add(this.wrapped("The file states two values, so neither is used. " + conflicts[k], 470,
				this.face(Packages.java.awt.Font.BOLD, 12), this.AMBER));
		}
		var who = this.leaf(this.str(M.file));
		var src = this.str(M.source);
		var how = "";
		if (M.route == "source" && src != "" && this.leaf(src) != who) how = ", its source " + this.leaf(M.source);
		else if (M.route == "info") how = ", from its own Info" + (src != "" ? ", the keys of " + this.leaf(src) : "");
		else if (M.route == "calibration only") how = ", its scale only (it names no file whose metadata can be read)";
		T.status.setText(this.escapeless(who != "" ? "Read " + who + how : "Filled in"));
		var lines = [];
		if (M.seriesCount > 1) lines.push("The file holds " + M.seriesCount + " series, and series " + ((M.series | 0) + 1) + " is read");
		if (M.channels > this.MAX) lines.push("The file holds " + M.channels + " channels, and the first " + this.MAX + " are shown");
		T.series.setText(lines.length > 0 ? this.escapeless(lines.join(". ")) : " ");
		T.ready = true;
		this.refresh(T);
		T.root.repaint();
	},
	// A note short enough for its column, whole in the tooltip
	short: function(note) {
		var s = this.str(note);
		if (s == "") return " ";
		if (s.length > 44) s = s.substring(0, 42) + "..";
		return this.escapeless(s);
	},

	closePress: function(T) {
		if (T.dialog) T.dialog.dispose();
	},

	// ======================== the window ========================

	show: function(spec) {
		if (Packages.java.awt.GraphicsEnvironment.isHeadless()) return "HEADLESS";
		var self = this;
		var sw = Packages.javax.swing;
		// Opened filled: spec.fields, or spec.read read here, before
		// the window is made and on the caller's thread
		var IM0 = null, M0 = null;
		if (spec.fields) M0 = spec.fields;
		else if (self.str(spec.read) != "") {
			try { IM0 = self.metadata(spec); } catch (e0) { IM0 = null; }
			if (IM0 !== null) {
				try { M0 = IM0.read("" + spec.read, spec.series ? spec.series : 0); } catch (e1) { M0 = { ok: false, file: "" + spec.read, why: "" + e1 }; }
			}
		}
		var run = function() {
			var T = self.build(spec, IM0);
			if (M0 !== null) self.fill(T, self.given(spec, M0));
			// Over the window that opened it, owned by it, when there is one
			// (the first window): modal to that window alone, so the window
			// waits as it is, cannot be answered under it, and keeps it on top,
			// while Fiji's own windows stay usable. Made with the owner alone,
			// then made modal: with a JFrame owner, JDialog(owner,
			// modality) also fits JDialog(Frame, String), and both engines
			// refuse it as ambiguous, so the button opened nothing
			var owner = (spec.owner != null && spec.owner instanceof Packages.java.awt.Window) ? spec.owner : null;
			var d = (owner != null) ? new sw.JDialog(owner) : new sw.JDialog();
			d.setTitle(self.str(spec.title) != "" ? self.str(spec.title) : "Resampling calculator");
			if (owner != null) d.setModalityType(Packages.java.awt.Dialog.ModalityType.DOCUMENT_MODAL);
			else d.setModal(true);
			d.setDefaultCloseOperation(sw.WindowConstants.DISPOSE_ON_CLOSE);
			var ijFrame = Packages.ij.IJ.getInstance();
			if (ijFrame != null && ijFrame.getIconImage() != null) d.setIconImage(ijFrame.getIconImage());
			d.setContentPane(T.root);
			d.getRootPane().setDefaultButton(T.close);
			d.pack();
			var area = Packages.java.awt.GraphicsEnvironment.getLocalGraphicsEnvironment().getMaximumWindowBounds();
			var at = self.place(d.getWidth(), d.getHeight(), owner != null ? owner.getBounds() : null, area);
			d.setLocation(at[0] | 0, at[1] | 0);
			T.dialog = d;
			T.close.requestFocusInWindow();
			// Modal: this returns once the window is closed
			d.setVisible(true);
		};
		try {
			if (sw.SwingUtilities.isEventDispatchThread()) run();
			else sw.SwingUtilities.invokeAndWait(new Packages.java.lang.Runnable({ run: run }));
		} catch (e) {
			// The program stopped while the window was up: nothing to say.
			// Anything else is the window failing, answered for the caller to
			// say (it was dropped here, and the button opened nothing)
			var je = (e != null && e.javaException != null) ? e.javaException : e;
			if (je instanceof Packages.java.lang.InterruptedException) return "Close";
			if (je instanceof Packages.java.lang.reflect.InvocationTargetException && je.getCause() != null) je = je.getCause();
			return "ERROR|" + je;
		}
		return "Close";
	},

	// Where a w x h window goes: over the owner's bounds, centred across them
	// and its top 40 px below theirs, so the owner's title bar shows; with no
	// owner, centred a third of the way down. Always whole on the screen's
	// usable area. [x, y]
	place: function(w, h, ob, area) {
		var x, y;
		if (ob != null) {
			x = ob.x + Math.floor((ob.width - w) / 2);
			y = ob.y + 40;
		} else {
			x = area.x + Math.floor((area.width - w) / 2);
			y = area.y + Math.floor((area.height - h) / 3);
		}
		x = Math.min(x, area.x + area.width - w);
		y = Math.min(y, area.y + area.height - h);
		x = Math.max(x, area.x);
		y = Math.max(y, area.y);
		return [x, y];
	},

	// Every component laid out at its size, for a picture drawn headless
	layoutTree: function(c) {
		c.doLayout();
		var kids = c.getComponents();
		for (var i = 0; i < kids.length; i++) this.layoutTree(kids[i]);
	},

	picture: function(spec, pngPath) {
		try {
			var awt = Packages.java.awt;
			var T = this.build(spec);
			var M = null;
			if (spec.fields) M = spec.fields;
			else if (spec.read) M = T.IM.read("" + spec.read, spec.series ? spec.series : 0);
			if (M !== null) this.fill(T, this.given(spec, M));
			var panel = T.root;
			var d = panel.getPreferredSize();
			panel.setSize(d);
			this.layoutTree(panel);
			this.layoutTree(panel);
			var img = new awt.image.BufferedImage(Math.max(1, d.width) | 0, Math.max(1, d.height) | 0, awt.image.BufferedImage.TYPE_INT_RGB);
			var g = img.createGraphics();
			g.setRenderingHint(awt.RenderingHints.KEY_TEXT_ANTIALIASING, awt.RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
			panel.printAll(g);
			g.dispose();
			if (!Packages.javax.imageio.ImageIO.write(img, "png", new Packages.java.io.File("" + pngPath))) return "FAILED|no PNG writer";
			return "OK";
		} catch (e) {
			return "FAILED|" + e;
		}
	},

	// The fields a file fills and the verdict on them, as lines of text. spec,
	// optional, finds the reader as show's does ({ root } or { metadataSource })
	scripted: function(path, series, spec) {
		var W = this.words();
		var IM;
		try { IM = this.metadata(spec ? spec : { root: "" }); } catch (e) { return "FAILED|Image metadata.js could not be loaded, " + e; }
		var M = IM.read(path, series ? series : 0);
		var self = this;
		var v = function(x, sig) { return (x === null || x === undefined) ? W.notStated : (typeof x === "number" ? self.fmt(x, sig) : "" + x); };
		var out = [];
		out.push("Read=" + (M.ok ? "OK" : "FAILED|" + M.why));
		out.push("Read from=" + IM.readFrom(M));
		if (M.seriesCount > 1) out.push("Series=" + ((M.series | 0) + 1) + " of " + M.seriesCount);
		out.push(W.pixel + "=" + v(M.pixel.value, 6) + "|" + M.pixel.note);
		out.push(W.na + "=" + v(M.na.value, 4) + "|" + M.na.note);
		out.push(W.microscope + "=" + v(M.modality.value) + "|" + M.modality.note);
		out.push(W.channels + "=" + M.channels);
		var n = Math.max(1, M.channels | 0);
		var wl = [], bl = [];
		for (var c = 0; c < n; c++) {
			var em = c < M.emission.length ? M.emission[c] : { value: null, note: W.notStated };
			var ex = c < M.excitation.length ? M.excitation[c] : { value: null, note: W.notStated };
			var bt = M.bright && c < M.bright.length ? M.bright[c] : { value: false, note: "" };
			out.push("Channel " + (c + 1) + "=" + v(c < M.names.length ? M.names[c] : null));
			out.push("Type " + (c + 1) + "=" + W.types[bt.value === true ? 1 : 0] + "|" + bt.note);
			bl.push(bt.value === true);
			out.push("Emission (nm) " + (c + 1) + "=" + v(em.value, 6) + "|" + em.note);
			out.push("Excitation (nm) " + (c + 1) + "=" + v(ex.value, 6) + "|" + ex.note);
			var rule = IM.samplingRule(M.modality.value);
			wl.push(rule !== null && rule.wave == "excitation" ? ex.value : em.value);
		}
		var V = IM.verdict(M.pixel.value, M.na.value, M.modality.value, wl, bl);
		for (var k = 0; k < V.length; k++) {
			out.push("Verdict " + (k + 1) + "=" + V[k].verdict + "|" + (V[k].needed === null ? W.notStated : this.fmt(V[k].needed, 4)) + "|" + V[k].why);
		}
		for (var q = 0; q < M.conflicts.length; q++) out.push("Conflict=" + M.conflicts[q]);
		return out.join("\n");
	}
};
