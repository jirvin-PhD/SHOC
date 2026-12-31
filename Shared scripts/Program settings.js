// Copyright (C) 2026 University of Rochester
// Licensed under the GNU General Public License v3.0 or later; see LICENSE.txt.
//
// PROGRAM SETTINGS, the program's central settings for the operator to
// change: a small dialog over
// the first window, opened from its button left of Calculate channel offset
// from beads, the first window staying up with its choices as they are, as the
// Resampling calculator's does. Five settings, each a label, a number field,
// its unit, its default and one need-to-know line:
//   Search range            px, 100   OffsetSearchRange
//   High-pass filter        px, 2     BackgroundFlattening, the Gaussian sigma
//                                     subtracted before matching
//   Structure score cutoff  5         STRUCTURE_MIN
//   Candidate margin        2         ShiftCandidateMargin, a ratio
//   Outlier distance        px, 5     AlignmentOutlierDistance, Many images'
//                                     review only
// Save writes the values and closes, Restore defaults fills the fields with the
// defaults and saves nothing, and Cancel closes. A value refused is said in red
// on the window, naming its setting, and nothing is written.
//
// THE FILE is the programs' own (ReadSettings, both programs): "SHOC image
// alignment.txt" in ImageJ's preferences folder, key=value lines. The window
// reads it on opening and shows what the programs would use: the file's value
// where the rule takes it, and the default where the programs' reader would
// replace it (a value refused, or none). Save keeps every other line, the last
// calculated offsets among them, and writes the five keys after the file's
// opening comment.
//
// ANOTHER PROGRAM'S FILE (FluoroMAP's Alignment settings): the spec can
// name the file, its keys, how Save writes it, and the line under a setting,
// so FluoroMAP opens this one window on its own config. Without those options
// the window is SHOC's, as above, and draws as it did.
//
// THE RULES are one rule per setting, here (refusal) and in the programs'
// reader (SettingRefusal, both programs), in the same words, so the programs
// use what this window would let be saved:
//   Search range            whole pixels, 1 or more: the channel screen's
//                           rule and words (SearchRangeRefusal)
//   High-pass filter        a number, 0.1 or more
//   Structure score cutoff  a number, 0 or more
//   Candidate margin        a number, 1 or more
//   Outlier distance        a number, more than 0
// A number is digits with a decimal point or none, after a minus sign or none,
// with spaces round it ignored. verify.sh's settings check holds the two
// texts to each other, case by case.
//
// Loaded from the root the launcher passes and evaluated with one call
// appended: eval(fileText + "\nProgramSettings;"). The calls:
//
//   ProgramSettings.show(spec)     the window, modal, waited on: "Save" or
//                                  "Cancel" when it closes ("HEADLESS" with no
//                                  screen, "ERROR|<why>" when it could not be
//                                  shown, for the caller to say). Safe from the
//                                  event thread (the first window's button).
//                                  With spec.owner, a dialog over that window,
//                                  modal to it alone
//   ProgramSettings.picture(spec, pngPath)   the window's content drawn
//                                  headless into a PNG, writing nothing: "OK"
//                                  or "FAILED|<why>"
//   ProgramSettings.path(spec)     the settings file's path, as the programs
//                                  build it, or spec.file
//   ProgramSettings.read(path, keys)   what the programs would use from that
//                                  file, keys optional as the spec's
//   ProgramSettings.refusal(key, text)   the rule: "" or the red line
//   ProgramSettings.fileText(old, values, name, keys)   the file's text once
//                                  saved, SHOC's way, keys optional
//   ProgramSettings.patchText(old, values, keys)   the file's text once saved
//                                  by FluoroMAP's ConfigPatch rule (spec.patch)
//   ProgramSettings.save(path, values, name, spec)   written: "OK" or
//                                  "ERROR|<why>", spec optional (its keys and
//                                  patch)
//   ProgramSettings.build(spec), press(T, which)  the window built and its
//                                  buttons pressed, never shown (the checks)
//
// THE SPEC, one JavaScript object literal:
//   title    the window's title, "Program settings" without
//   name     the plugin's name (PLUGIN_NAME), the settings file's name
//   folder   optional: a folder in place of ImageJ's preferences folder (a
//            check's)
//   file     optional: the settings file's full path, in place of folder and
//            name (FluoroMAP's config)
//   keys     optional: { setting: key }, the key the file holds a setting
//            under, each setting named by SHOC's key (ITEMS). A setting not
//            named keeps SHOC's key (FluoroMAP's structure cutoff)
//   patch    optional: true, Save writes by FluoroMAP's ConfigPatch rule, not
//            SHOC's: each key's line replaced where it stands, one
//            line kept where the file holds it twice, a key the file lacks
//            added at the end in the file's order, every other line kept,
//            blank lines and carriage returns dropped, no opening comment
//            added. A missing file is made holding the five keys alone
//   lines    optional: { setting: text }, the line under a setting in place
//            of SHOC's, need-to-know only, no end period
//   owner    show only, optional: the window it opens over and is owned by
//   values   picture only, optional: { setting: text } typed into the fields
//   check    picture only, optional: true shows the first refusal in red, as
//            Save would, and writes nothing
//
// A modal Swing dialog, drawn in the Resampling calculator's materials (End of
// run.js's palette and button). ES5 for both engines (the Rhino 1.7.14 and
// Nashorn intersection): var only, Packages.* names, object-literal adapters
// for interfaces, Color(int). Pure ASCII.

var ProgramSettings = {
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

	TITLE: "Program settings",
	// The settings file's opening line when the window writes it first, the
	// programs' own (ReadSettings, SaveLastOffsets)
	HEADER: " settings. Delete this file to return to the defaults.",
	// The five settings, in the window's order. key is the settings
	// file's, the programs' variable's name. def is the measured constant's
	// value, as the programs' reader falls back to it. Need-to-know lines only,
	// no end period
	ITEMS: [
		{ key: "OffsetSearchRange", label: "Search range", unit: "px", def: "100",
			line: "The largest shift looked for, each way. The channel screen can change it for one run" },
		{ key: "BackgroundFlattening", label: "High-pass filter", unit: "px", def: "2",
			line: "Sigma of the Gaussian blur subtracted from each channel before matching" },
		{ key: "STRUCTURE_MIN", label: "Structure score cutoff", unit: "", def: "5",
			line: "Below it a channel is not measured, and a reference below it aligns nothing" },
		{ key: "ShiftCandidateMargin", label: "Candidate margin", unit: "", def: "2",
			line: "A shift is clear when its peak is at least this many times the runner-up's" },
		{ key: "AlignmentOutlierDistance", label: "Outlier distance", unit: "px", def: "5",
			line: "Many images only: at review, shifts farther than this from the median are outliers" }
	],
	// The keys in the file's order, the programs' defaults file's
	FILE_ORDER: ["OffsetSearchRange", "BackgroundFlattening", "ShiftCandidateMargin", "AlignmentOutlierDistance", "STRUCTURE_MIN"],

	// ======================== the rules ========================

	str: function(v) { return (v === null || v === undefined) ? "" : "" + v; },
	// Java's trim, as the macro language's String.trim: every character up to
	// a space off both ends
	trim: function(v) { return "" + new Packages.java.lang.String(this.str(v)).trim(); },
	item: function(key) {
		for (var i = 0; i < this.ITEMS.length; i++) {
			if (this.ITEMS[i].key == key) return this.ITEMS[i];
		}
		return null;
	},
	// The line under a setting: spec.lines', else SHOC's
	lineOf: function(spec, it) {
		if (spec && spec.lines && spec.lines[it.key] !== undefined && spec.lines[it.key] !== null) return this.str(spec.lines[it.key]);
		return it.line;
	},

	// "" when the text is taken for the setting, else the red line naming it
	refusal: function(key, text) {
		var t = this.trim(text);
		if (key == "OffsetSearchRange") {
			if (!/^[0-9]+$/.test(t)) return "Enter the search range in whole pixels, such as 100";
			if (parseInt(t, 10) < 1) return "The search range must be 1 px or more";
			return "";
		}
		var number = /^-?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)$/.test(t);
		var v = number ? parseFloat(t) : NaN;
		if (key == "BackgroundFlattening") {
			if (!number) return "Enter the high-pass filter in pixels, such as 2";
			if (v < 0.1) return "The high-pass filter must be 0.1 px or more";
			return "";
		}
		if (key == "STRUCTURE_MIN") {
			if (!number) return "Enter the structure score cutoff as a number, such as 5";
			if (v < 0) return "The structure score cutoff must be 0 or more";
			return "";
		}
		if (key == "ShiftCandidateMargin") {
			if (!number) return "Enter the candidate margin as a number, such as 2";
			if (v < 1) return "The candidate margin must be 1 or more";
			return "";
		}
		if (key == "AlignmentOutlierDistance") {
			if (!number) return "Enter the outlier distance in pixels, such as 5";
			if (v <= 0) return "The outlier distance must be more than 0 px";
			return "";
		}
		return "Not a setting: " + key;
	},

	// ======================== the file ========================

	// The key the file holds a setting under: spec.keys', else SHOC's
	fileKey: function(keys, key) {
		if (keys && keys[key] !== undefined && keys[key] !== null && this.str(keys[key]) != "") return this.str(keys[key]);
		return key;
	},
	// The settings file, as the programs build it: ImageJ's preferences folder
	// (or spec.folder), its separators made forward, then "<name>.txt". Or
	// spec.file, its separators made forward
	path: function(spec) {
		if (spec && this.str(spec.file) != "") return this.str(spec.file).replace(/\\/g, "/");
		var dir = this.str(spec ? spec.folder : "");
		if (dir == "") {
			var p = Packages.ij.IJ.getDirectory("preferences");
			dir = (p == null) ? "" : "" + p;
		}
		if (dir == "") return "";
		dir = dir.replace(/\\/g, "/");
		if (dir.charAt(dir.length - 1) != "/") dir += "/";
		return dir + this.str(spec ? spec.name : "") + ".txt";
	},
	readText: function(path) {
		var f = new Packages.java.io.File(this.str(path));
		if (!f.isFile()) return null;
		return "" + new Packages.java.lang.String(Packages.java.nio.file.Files.readAllBytes(f.toPath()), "UTF-8");
	},
	// A key's text as the programs' GetStoredParameter reads it: the first line
	// starting "<key>=", carriage returns dropped; null for none
	stored: function(lines, key) {
		for (var i = 0; i < lines.length; i++) {
			if (lines[i].indexOf(key + "=") == 0) return lines[i].substring(key.length + 1).replace(/\r/g, "");
		}
		return null;
	},
	defaults: function() {
		var out = {};
		for (var i = 0; i < this.ITEMS.length; i++) out[this.ITEMS[i].key] = this.ITEMS[i].def;
		return out;
	},
	// What the programs would use from the file at path: { exists, values,
	// replaced }. values holds each setting's text as the field shows it, the
	// file's trimmed where the rule takes it and the default where not.
	// replaced lists the settings the file states and the reader would
	// replace. keys, optional, as the spec's
	read: function(path, keys) {
		var out = { exists: false, values: this.defaults(), replaced: [] };
		var text = this.readText(path);
		if (text === null) return out;
		out.exists = true;
		var lines = text.split("\n");
		for (var i = 0; i < this.ITEMS.length; i++) {
			var key = this.ITEMS[i].key;
			var raw = this.stored(lines, this.fileKey(keys, key));
			if (raw === null) continue;
			if (this.refusal(key, raw) == "") out.values[key] = this.trim(raw);
			else out.replaced.push(key);
		}
		return out;
	},
	// The line that names a setting, or null. keys, optional, as the spec's
	keyOf: function(line, keys) {
		for (var i = 0; i < this.FILE_ORDER.length; i++) {
			if (line.indexOf(this.fileKey(keys, this.FILE_ORDER[i]) + "=") == 0) return this.FILE_ORDER[i];
		}
		return null;
	},
	// The file's text once saved: its opening comment lines kept (the
	// programs' own line when there are none), the five keys in the file's
	// order, then every other line as it was, the last calculated offsets
	// among them. Every earlier line naming a setting is dropped. keys,
	// optional, as the spec's
	fileText: function(old, values, name, keys) {
		var lines = (this.str(old) == "") ? [] : this.str(old).replace(/\r/g, "").split("\n");
		var head = [], rest = [], i = 0;
		while (i < lines.length && lines[i].indexOf("#") == 0 && lines[i].indexOf("# The last calculated") != 0) {
			head.push(lines[i]);
			i++;
		}
		for (; i < lines.length; i++) {
			if (this.keyOf(lines[i], keys) !== null) continue;
			rest.push(lines[i]);
		}
		while (rest.length > 0 && rest[rest.length - 1] == "") rest.pop();
		if (head.length == 0) head.push("# " + this.str(name) + this.HEADER);
		var out = head.slice(0);
		for (var k = 0; k < this.FILE_ORDER.length; k++) out.push(this.fileKey(keys, this.FILE_ORDER[k]) + "=" + this.trim(values[this.FILE_ORDER[k]]));
		for (var r = 0; r < rest.length; r++) out.push(rest[r]);
		return out.join("\n") + "\n";
	},
	// The file's text once saved by FluoroMAP's ConfigPatch rule (spec.patch), its keys as the spec's: each key's first line takes the new
	// value where it stands and a later line of the same key is dropped, a
	// key the file lacks goes at the end in the file's order, every other line
	// is kept as it was, and blank lines and carriage returns are dropped. A
	// key is matched as the programs read it, the line starting "<key>=", case
	// counting
	patchText: function(old, values, keys) {
		var want = [], done = [];
		for (var k = 0; k < this.FILE_ORDER.length; k++) {
			want.push(this.fileKey(keys, this.FILE_ORDER[k]) + "=");
			done.push(false);
		}
		var lines = (this.str(old) == "") ? [] : this.str(old).split("\n");
		var out = [];
		for (var i = 0; i < lines.length; i++) {
			var line = lines[i].replace(/\r/g, "");
			if (line == "") continue;
			var hit = -1;
			for (var j = 0; j < want.length; j++) {
				if (line.indexOf(want[j]) == 0) hit = j;
			}
			if (hit < 0) {
				out.push(line);
				continue;
			}
			if (done[hit]) continue;
			out.push(want[hit] + this.trim(values[this.FILE_ORDER[hit]]));
			done[hit] = true;
		}
		for (var m = 0; m < want.length; m++) {
			if (!done[m]) out.push(want[m] + this.trim(values[this.FILE_ORDER[m]]));
		}
		return out.join("\n") + "\n";
	},
	// The values written to path, its folder made when missing: "OK" or
	// "ERROR|<why>". spec, optional: its keys, and patch for FluoroMAP's rule
	save: function(path, values, name, spec) {
		try {
			var f = new Packages.java.io.File(this.str(path));
			var dir = f.getParentFile();
			if (dir != null && !dir.isDirectory()) dir.mkdirs();
			var old = this.readText(path);
			var keys = spec ? spec.keys : null;
			var text = (spec && spec.patch === true) ? this.patchText(old === null ? "" : old, values, keys)
				: this.fileText(old === null ? "" : old, values, name, keys);
			Packages.java.nio.file.Files.write(f.toPath(), new Packages.java.lang.String(text).getBytes("UTF-8"));
			return "OK";
		} catch (e) {
			return "ERROR|" + e;
		}
	},

	// ======================== the materials ========================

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
		return new Packages.java.awt.Font(this.hasFamily("Segoe UI") ? "Segoe UI" : "SansSerif", style, size);
	},
	label: function(text, font, color) {
		var l = new Packages.javax.swing.JLabel(this.str(text) == "" ? " " : this.str(text));
		l.setFont(font);
		l.setForeground(new Packages.java.awt.Color(color));
		l.setAlignmentX(0);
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
	gc: function(x, y, w, top, bottom) {
		var awt = Packages.java.awt;
		var g = new awt.GridBagConstraints();
		g.gridx = x;
		g.gridy = y;
		g.gridwidth = w;
		g.anchor = awt.GridBagConstraints.WEST;
		g.insets = new awt.Insets(top, 0, bottom, 12);
		return g;
	},

	// ======================== the window ========================

	// The window's content, every field filled from the file, never shown:
	// T, for show, picture and the checks
	build: function(spec) {
		var self = this;
		var awt = Packages.java.awt;
		var sw = Packages.javax.swing;
		var T = { spec: spec, path: this.path(spec), name: this.str(spec.name), fields: {}, dialog: null, answer: "Cancel" };
		T.file = this.read(T.path, spec.keys);
		var bg = new awt.Color(this.BG);
		var fb = this.face(awt.Font.BOLD, 13), fp = this.face(awt.Font.PLAIN, 13), fs = this.face(awt.Font.PLAIN, 12);
		var root = new sw.JPanel();
		root.setLayout(new sw.BoxLayout(root, sw.BoxLayout.Y_AXIS));
		root.setBackground(bg);
		root.setBorder(sw.BorderFactory.createEmptyBorder(18, 20, 18, 20));
		// No heading and no line at the top: the title bar names the window, as
		// the Resampling calculator's does
		var card = new sw.JPanel(new awt.GridBagLayout());
		card.setBackground(new awt.Color(this.CARD));
		card.setBorder(sw.BorderFactory.createCompoundBorder(
			sw.BorderFactory.createLineBorder(new awt.Color(this.FRAME), 1),
			sw.BorderFactory.createEmptyBorder(10, 14, 12, 14)));
		card.setAlignmentX(0);
		for (var i = 0; i < this.ITEMS.length; i++) {
			var it = this.ITEMS[i];
			var top = (i == 0) ? 2 : 12;
			card.add(this.label(it.label, fb, this.INK), this.gc(0, 2 * i, 1, top, 2));
			var field = new sw.JTextField(T.file.values[it.key], 7);
			field.setFont(fp);
			// SwingConstants itself: Nashorn reads a constant JTextField only inherits as undefined, which set the numbers centred
			field.setHorizontalAlignment(sw.SwingConstants.RIGHT);
			card.add(field, this.gc(1, 2 * i, 1, top, 2));
			card.add(this.label(it.unit, fp, this.INK), this.gc(2, 2 * i, 1, top, 2));
			card.add(this.label("Default " + it.def, fs, this.MUTED), this.gc(3, 2 * i, 1, top, 2));
			card.add(this.label(this.lineOf(spec, it), fs, this.SOFT), this.gc(0, 2 * i + 1, 4, 0, 0));
			T.fields[it.key] = field;
		}
		root.add(card);
		root.add(sw.Box.createVerticalStrut(10));
		// The red line, as SHOC's other windows refuse: one line, the first
		// value refused, naming its setting
		T.red = this.label(" ", fp, this.RED);
		root.add(T.red);
		root.add(sw.Box.createVerticalStrut(10));
		// Save and Cancel on the left, Restore defaults on the right, apart
		var row = new sw.JPanel(new awt.BorderLayout(24, 0));
		row.setBackground(bg);
		row.setAlignmentX(0);
		var left = new sw.JPanel(new awt.FlowLayout(awt.FlowLayout.LEFT, 0, 0));
		left.setBackground(bg);
		T.save = this.button("Save", true);
		T.cancel = this.button("Cancel", false);
		T.restore = this.button("Restore defaults", false);
		left.add(T.save);
		left.add(sw.Box.createHorizontalStrut(12));
		left.add(T.cancel);
		var right = new sw.JPanel(new awt.FlowLayout(awt.FlowLayout.RIGHT, 0, 0));
		right.setBackground(bg);
		right.add(T.restore);
		row.add(left, awt.BorderLayout.WEST);
		row.add(right, awt.BorderLayout.EAST);
		row.setMaximumSize(new awt.Dimension(32767, row.getPreferredSize().height | 0));
		root.add(row);
		T.save.addActionListener(new awt.event.ActionListener({ actionPerformed: function(e) { self.press(T, "save"); } }));
		T.cancel.addActionListener(new awt.event.ActionListener({ actionPerformed: function(e) { self.press(T, "cancel"); } }));
		T.restore.addActionListener(new awt.event.ActionListener({ actionPerformed: function(e) { self.press(T, "defaults"); } }));
		T.root = root;
		return T;
	},

	// The fields' texts, { key: text }
	typed: function(T) {
		var out = {};
		for (var i = 0; i < this.ITEMS.length; i++) out[this.ITEMS[i].key] = "" + T.fields[this.ITEMS[i].key].getText();
		return out;
	},
	// The first value refused, said in red with its field focused: its words,
	// or "" with the red line cleared when every value is taken
	check: function(T) {
		var typed = this.typed(T);
		for (var i = 0; i < this.ITEMS.length; i++) {
			var why = this.refusal(this.ITEMS[i].key, typed[this.ITEMS[i].key]);
			if (why != "") {
				T.red.setText(why);
				T.fields[this.ITEMS[i].key].requestFocusInWindow();
				return why;
			}
		}
		T.red.setText(" ");
		return "";
	},
	// A button pressed: "save" writes and closes, or refuses in red and
	// writes nothing; "defaults" fills the fields and saves nothing; "cancel"
	// closes. Answers what was done: "Saved", the refusal, "ERROR|<why>",
	// "Defaults" or "Cancel"
	press: function(T, which) {
		if (which == "defaults") {
			for (var i = 0; i < this.ITEMS.length; i++) T.fields[this.ITEMS[i].key].setText(this.ITEMS[i].def);
			T.red.setText(" ");
			return "Defaults";
		}
		if (which == "save") {
			var why = this.check(T);
			if (why != "") return why;
			var done = this.save(T.path, this.typed(T), T.name, T.spec);
			if (done != "OK") {
				T.red.setText("The settings could not be saved: " + done.substring(6));
				return done;
			}
			T.answer = "Save";
			if (T.dialog != null) T.dialog.dispose();
			return "Saved";
		}
		T.answer = "Cancel";
		if (T.dialog != null) T.dialog.dispose();
		return "Cancel";
	},

	show: function(spec) {
		if (Packages.java.awt.GraphicsEnvironment.isHeadless()) return "HEADLESS";
		var self = this;
		var sw = Packages.javax.swing;
		var box = { answer: "Cancel" };
		var run = function() {
			var T = self.build(spec);
			// Over the window that opened it, owned by it: modal to that window
			// alone, so the first window waits as it is, while Fiji's own windows
			// stay usable. Made with the owner alone, then made modal, as the
			// Resampling calculator is: JDialog(owner, modality) is
			// ambiguous to both engines with a JFrame owner
			var owner = (spec.owner != null && spec.owner instanceof Packages.java.awt.Window) ? spec.owner : null;
			var d = (owner != null) ? new sw.JDialog(owner) : new sw.JDialog();
			d.setTitle(self.str(spec.title) != "" ? self.str(spec.title) : self.TITLE);
			if (owner != null) d.setModalityType(Packages.java.awt.Dialog.ModalityType.DOCUMENT_MODAL);
			else d.setModal(true);
			d.setDefaultCloseOperation(sw.WindowConstants.DISPOSE_ON_CLOSE);
			var ijFrame = Packages.ij.IJ.getInstance();
			if (ijFrame != null && ijFrame.getIconImage() != null) d.setIconImage(ijFrame.getIconImage());
			d.setContentPane(T.root);
			d.getRootPane().setDefaultButton(T.save);
			d.pack();
			d.setResizable(false);
			var area = Packages.java.awt.GraphicsEnvironment.getLocalGraphicsEnvironment().getMaximumWindowBounds();
			var at = self.place(d.getWidth(), d.getHeight(), owner != null ? owner.getBounds() : null, area);
			d.setLocation(at[0] | 0, at[1] | 0);
			T.dialog = d;
			T.save.requestFocusInWindow();
			// Modal: this returns once the window is closed
			d.setVisible(true);
			box.answer = T.answer;
		};
		try {
			if (sw.SwingUtilities.isEventDispatchThread()) run();
			else sw.SwingUtilities.invokeAndWait(new Packages.java.lang.Runnable({ run: run }));
		} catch (e) {
			var je = (e != null && e.javaException != null) ? e.javaException : e;
			if (je instanceof Packages.java.lang.InterruptedException) return "Cancel";
			if (je instanceof Packages.java.lang.reflect.InvocationTargetException && je.getCause() != null) je = je.getCause();
			return "ERROR|" + je;
		}
		return box.answer;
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

	layoutTree: function(c) {
		c.doLayout();
		var kids = c.getComponents();
		for (var i = 0; i < kids.length; i++) this.layoutTree(kids[i]);
	},

	// The window's content drawn headless into a PNG, its fields from the file
	// and spec.values, the first refusal in red with spec.check. Writes no
	// settings
	picture: function(spec, pngPath) {
		try {
			var awt = Packages.java.awt;
			var T = this.build(spec);
			if (spec.values) {
				for (var i = 0; i < this.ITEMS.length; i++) {
					var k = this.ITEMS[i].key;
					if (spec.values[k] !== undefined) T.fields[k].setText(this.str(spec.values[k]));
				}
			}
			if (spec.check === true) this.check(T);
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
	}
};
