// Copyright (C) 2026 University of Rochester
// Licensed under the GNU General Public License v3.0 or later; see LICENSE.txt.
//
// FluoroMAP's end-of-run window: what a program says when it has finished, and
// the way on to the next one: the end of a program should
// feel like a pipeline, not a full stop. It replaces the "... complete"
// waitForUser and the measurement routines' "Measurement complete" dialog, and
// carries everything they said, word for word.
//
// Loaded by EndOfRun in both shared blocks, from the root the main menu passes,
// and evaluated through eval("script") with one call appended, as every other
// script-built window is. The entry points:
//
//   EndOfRun.show(spec)      puts the window up, waits on it, and returns the
//                            answer as text
//   EndOfRun.build(spec, H)  everything but showing it, so a test can drive the
//                            same objects; H is what handoff() returned
//   EndOfRun.handoff()       what the main menu left for this run, parsed, or
//                            null when the program was not started from it
//   EndOfRun.target(spec, H) the step Proceed goes to, { id, label }, or null
//
// TWO BUTTONS. "Proceed to <step>", blue and on Enter, then "Accept and
// close", grey. Accept and close, and closing the window, end the program as
// OK did. Proceed ends it too, and leaves the step's id for the menu, which
// starts that step once this program has returned - so the next step runs
// through the menu's own run path, with its busy flag, its crash marker and
// its root, exactly as if its card had been pressed.
//
// THE MENU DECIDES WHAT COMES NEXT, NOT THE PROGRAM. Each manifest entry's
// `next` names the step after it; the menu hands it over before the program
// starts (RunEntry, EndOfRunHandoff in the launcher), as an ImageJ property.
// No `next`, or a program started any other way, and there is no Proceed:
// the window is Accept and close alone. A program cannot name a step the
// manifest does not hold, so order has one authority.
//
// PAST AN OPTIONAL STEP (Segmentation's window where a
// Quality check follows). When the manifest's next step is marked optional, the
// handoff also names the step after it, and the window has two ways on and no
// Accept and close: "Proceed to <the step after>", blue and on Enter, then
// "Proceed to <the optional step>", white, on its right. Closing the window
// still ends the program with nothing left for the menu.
//
// THE MAP (spec.map, Setup only). A short "Still to do" under the message: the
// steps after this one on its line, the step Proceed goes to marked in blue.
// Labels only - the menu holds the detail.
//
// STRAIGHT ON (Image processing goes straight into
// Segmentation, with no window between them). When the handoff carries
// `straight` and there is a step to go to, no window is built: the step's id
// is left for the menu as Proceed leaves it, and the message - title, body as
// shown with a Proceed, notes - is left in CARRY_KEY, or spec.carry in its
// place when the program gives one. The menu hands it to the next program as
// BEFORE_KEY, and that program shows it: Segmentation's start window after By
// hand, or, after an automatic method, Segmentation's own end-of-run window,
// to which Image processing hands only the lines Segmentation does not say
// itself (one background process, so nothing said twice).
// The manifest decides, by the entry's `straightOn`; a program started any
// other way gets the window as ever, and carry is not read.
//
// A REPEAT (guidelines, Repeat analysis): the main menu
// runs this program as one step of a chain and sets REPEAT_KEY. No window is
// built: the whole message - title, body, notes, as the closing report shows
// it, never spec.carry - is left in CARRY_KEY and REPEAT_DONE in PROCEED_KEY,
// which the menu reads as "this step finished" before it starts the next.
// noProceed (Setup while the images it prepares are owed) shows the window as
// ever and leaves no proceed, so the chain stops there.
//
// THE HANDOFF, the ImageJ property NEXT_KEY, lines of tab-separated fields:
//   next     <id> <label>        the manifest's next step, if it names one
//   straight <0|1>               1 to go straight on, with no window
//   past     <id> <label>        what follows next, when next is optional
//   step     <id> <label>        each later entry on this one's line, in order
// Written by the menu before the program starts, removed when it returns.
//
// THE SPEC, one JavaScript object literal:
//   title     the window's title, never repeated as a heading in it.
//             The message carried on starts with it
//   body      the message, lines split on "\n"; a line of " " is a gap
//   notes     smaller text under it, the same way; "" for none
//   map       true for the Still to do map; may be absent
//   noProceed true for no Proceed button, whatever the handoff names: Setup's,
//             while the images it prepares are owed (Image processing would
//             refuse to run). May be absent
//   menuLine  a line of body that says where in the main menu the next step
//             is; left out while the window has a Proceed button, which opens
//             that step itself (a window must not send the
//             operator to the menu for what its own button opens). Kept in the
//             body by the macro, so the fallback dialog and a window with no
//             Proceed still say it. May be absent
//   carry     what to hand the next program when going straight on, in place
//             of title, body and notes; "" hands nothing. Read only then.
//             May be absent
//   scripted  "" for the operator; anything else is returned as it stands,
//             with no window built (a harness answers for the operator)
//
// THE ANSWER: button=proceed, then proceed=<id> on its own line; button=accept;
// straight, then proceed=<id>, when it went straight on with no window; CLOSED
// when the window was closed; HEADLESS when there is no screen.
//
// A FRAME, NOT A DIALOG OWNED BY IMAGEJ, like every script-built window here
// (guidelines, Script-built windows are frames): a taskbar button and a place
// in Alt-Tab. Drawn in Setup's materials - BasicButtonUI in the palette of the
// thresholding windows and the menu, Segoe UI where it is installed.
//
// ES5 floor, both engines (rulebook, Which JavaScript engine answers): var only,
// object-literal adapters, Packages.* names, Color(int) - never
// Color(int,int,int), which Rhino resolves to the float constructor.
var EndOfRun = {
	NEXT_KEY: "FluoroMAP.next",
	PROCEED_KEY: "FluoroMAP.proceed",
	CARRY_KEY: "FluoroMAP.carry",
	REPEAT_KEY: "FluoroMAP.repeat",
	REPEAT_DONE: "repeat",

	BG: 0xF0F0F0,
	CARD: 0xFFFFFF,
	INK: 0x1A1A1A,
	SOFT: 0x505050,
	MUTED: 0x8A8A8A,
	FRAME: 0xC4C4C4,
	EDGE: 0xA8A8A8,
	GREY: 0xE4E4E4,
	BLUE: 0x0067C0,

	// Narrowest the window packs to, so a two-line message does not get a
	// window narrower than its own buttons look right in
	MIN_W: 440,
	MARK_D: 12,

	str: function(v) { return (v == null) ? "" : ("" + v); },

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

	// What the menu left, or null. Parsed, never trusted: a line that does not
	// split as it should is skipped.
	handoff: function() {
		var raw = Packages.ij.IJ.getProperty(this.NEXT_KEY);
		if (raw == null) return null;
		var H = { next: null, past: null, straight: false, steps: [] };
		var lines = ("" + raw).split("\n");
		for (var i = 0; i < lines.length; i++) {
			var f = lines[i].split("\t");
			if (f[0] == "next" && f.length >= 3) H.next = { id: f[1], label: f[2] };
			if (f[0] == "past" && f.length >= 3) H.past = { id: f[1], label: f[2] };
			if (f[0] == "straight" && f.length >= 2) H.straight = (f[1] == "1");
			if (f[0] == "step" && f.length >= 3) H.steps.push({ id: f[1], label: f[2] });
		}
		return H;
	},

	target: function(spec, H) {
		if (H == null) return null;
		if (spec.noProceed === true) return null;
		return H.next;
	},

	// A label of the text as given
	label: function(text, font, color) {
		var sw = Packages.javax.swing;
		var l = new sw.JLabel(text == "" ? " " : text);
		l.setFont(font);
		l.setForeground(new Packages.java.awt.Color(color));
		l.setAlignmentX(0);
		return l;
	},

	// Lines as they came, one label each: the messages are hand-wrapped for the
	// dialog they replace, so wrapping them again would break them twice. A line
	// of " " is the gap waitForUser drew for it.
	lines: function(panel, text, font, color, gap) {
		var sw = Packages.javax.swing;
		var L = this.str(text).replace(/\r/g, "").split("\n");
		for (var i = 0; i < L.length; i++) {
			if (L[i].replace(/\s+/g, "") == "") {
				panel.add(sw.Box.createVerticalStrut(gap));
				continue;
			}
			panel.add(this.label(L[i], font, color));
		}
	},

	// The body as shown: spec.menuLine left out while there is a Proceed
	bodyFor: function(spec, goes) {
		var body = this.str(spec.body).replace(/\r/g, "");
		var drop = this.str(spec.menuLine);
		if (goes == null || drop == "") return body;
		var L = body.split("\n");
		var kept = [];
		for (var i = 0; i < L.length; i++) {
			if (L[i] != drop) kept.push(L[i]);
		}
		return kept.join("\n");
	},

	// The menu's not-run ring, or a filled blue disc for where Proceed goes
	mark: function(on) {
		var awt = Packages.java.awt;
		var d = this.MARK_D;
		var self = this;
		return new Packages.javax.swing.Icon({
			getIconWidth: function() { return d; },
			getIconHeight: function() { return d; },
			paintIcon: function(c, g, x, y) {
				var g2 = g.create();
				g2.setRenderingHint(awt.RenderingHints.KEY_ANTIALIASING, awt.RenderingHints.VALUE_ANTIALIAS_ON);
				if (on) {
					g2.setColor(new awt.Color(self.BLUE));
					g2.fillOval(x, y, d - 1, d - 1);
				} else {
					g2.setColor(new awt.Color(self.MUTED));
					g2.setStroke(new awt.BasicStroke(1.5));
					g2.drawOval(x + 1, y + 1, d - 3, d - 3);
				}
				g2.dispose();
			}
		});
	},

	mapRow: function(text, on) {
		var l = this.label(text, this.face(on ? Packages.java.awt.Font.BOLD : Packages.java.awt.Font.PLAIN, 14),
			on ? this.BLUE : this.INK);
		l.setIcon(this.mark(on));
		l.setIconTextGap(8);
		return l;
	},

	// Still to do: the later steps on this one's line, as a white card
	map: function(spec, H, T, goes) {
		var awt = Packages.java.awt;
		var sw = Packages.javax.swing;
		var card = new sw.JPanel();
		card.setLayout(new sw.BoxLayout(card, sw.BoxLayout.Y_AXIS));
		card.setBackground(new awt.Color(this.CARD));
		card.setBorder(sw.BorderFactory.createCompoundBorder(
			sw.BorderFactory.createLineBorder(new awt.Color(this.FRAME), 1),
			sw.BorderFactory.createEmptyBorder(10, 14, 12, 14)));
		card.setAlignmentX(0);
		card.add(this.label("Still to do", this.face(awt.Font.BOLD, 14), this.INK));
		card.add(sw.Box.createVerticalStrut(8));
		var goesId = (goes == null) ? "" : goes.id;
		var rows = 0;
		for (var i = 0; i < H.steps.length; i++) {
			var s = H.steps[i];
			if (rows > 0) card.add(sw.Box.createVerticalStrut(6));
			card.add(this.mapRow(s.label, s.id == goesId));
			rows++;
		}
		card.setMaximumSize(new awt.Dimension(32767, card.getPreferredSize().height));
		return rows > 0 ? card : null;
	},

	// filled is the blue button; white, for an unfilled one, is white, not grey
	button: function(label, filled, white) {
		var awt = Packages.java.awt;
		var sw = Packages.javax.swing;
		var b = new sw.JButton("" + label);
		b.setUI(new sw.plaf.basic.BasicButtonUI());
		b.setFont(this.face(awt.Font.BOLD, 14));
		b.setBackground(new awt.Color(filled ? this.BLUE : (white === true ? this.CARD : this.GREY)));
		b.setForeground(new awt.Color(filled ? 0xFFFFFF : this.INK));
		b.setBorder(sw.BorderFactory.createCompoundBorder(
			sw.BorderFactory.createLineBorder(new awt.Color(filled ? this.BLUE : this.EDGE), 1),
			sw.BorderFactory.createEmptyBorder(10, 18, 10, 18)));
		b.setOpaque(true);
		b.setFocusPainted(false);
		b.setCursor(awt.Cursor.getPredefinedCursor(awt.Cursor.HAND_CURSOR));
		return b;
	},

	build: function(spec, H) {
		var awt = Packages.java.awt;
		var sw = Packages.javax.swing;
		var ij = Packages.ij;
		var self = this;
		var T = { spec: spec, answer: null, buttons: {}, proceedId: "",
			reply: new Packages.java.util.concurrent.atomic.AtomicReference(),
			latch: new Packages.java.util.concurrent.CountDownLatch(1) };
		var goes = this.target(spec, H);
		T.goes = goes;

		var dlg = new sw.JFrame(this.str(spec.title));
		var ijFrame = ij.IJ.getInstance();
		if (ijFrame != null) {
			if (ijFrame.getIconImage() != null) dlg.setIconImage(ijFrame.getIconImage());
		}
		dlg.setDefaultCloseOperation(sw.WindowConstants.DO_NOTHING_ON_CLOSE);
		T.dialog = dlg;
		var bg = new awt.Color(this.BG);

		var root = new sw.JPanel();
		root.setLayout(new sw.BoxLayout(root, sw.BoxLayout.Y_AXIS));
		root.setBackground(bg);
		root.setBorder(sw.BorderFactory.createEmptyBorder(18, 20, 18, 20));
		T.root = root;

		// No heading: the title bar names the window
		this.lines(root, this.bodyFor(spec, goes), this.face(awt.Font.PLAIN, 14), this.INK, 10);
		if (this.str(spec.notes) != "") {
			root.add(sw.Box.createVerticalStrut(10));
			this.lines(root, spec.notes, this.face(awt.Font.PLAIN, 12), this.SOFT, 8);
		}
		if (spec.map && H != null) {
			var card = this.map(spec, H, T, goes);
			if (card != null) {
				root.add(sw.Box.createVerticalStrut(16));
				root.add(card);
			}
		}
		root.add(sw.Box.createVerticalStrut(18));

		var finish = function(answer, id) {
			if (T.answer != null) return;
			// Left for the menu before the macro is released, so it is there
			// when the program returns and the menu looks
			if (id != "") ij.IJ.setProperty(self.PROCEED_KEY, "" + id);
			T.answer = answer;
			T.reply.set("" + answer);
			T.latch.countDown();
		};
		var row = new sw.JPanel(new awt.FlowLayout(awt.FlowLayout.LEFT, 0, 0));
		row.setBackground(bg);
		row.setAlignmentX(0);
		var proceedTo = function(step, filled, white) {
			var b = self.button("Proceed to " + step.label, filled, white);
			b.addActionListener(new awt.event.ActionListener({ actionPerformed: function(e) {
				finish("button=proceed\nproceed=" + step.id, step.id);
			} }));
			row.add(b);
			return b;
		};
		// Past an optional step, blue goes beyond it and white goes to it
		var past = (goes != null) ? H.past : null;
		var main = (past != null) ? past : goes;
		if (main != null) {
			T.buttons.proceed = proceedTo(main, true, false);
			row.add(sw.Box.createHorizontalStrut(12));
		}
		if (past != null) {
			T.buttons.optional = proceedTo(goes, false, true);
		} else {
			var bOk = this.button("Accept and close", false);
			bOk.addActionListener(new awt.event.ActionListener({ actionPerformed: function(e) {
				finish("button=accept", "");
			} }));
			row.add(bOk);
			T.buttons.accept = bOk;
		}
		root.add(row);
		// Enter is Proceed where there is one, Accept and close otherwise
		T.buttons.first = (main != null) ? T.buttons.proceed : T.buttons.accept;
		dlg.getRootPane().setDefaultButton(T.buttons.first);

		var none = function(e) {};
		dlg.addWindowListener(new awt.event.WindowListener({
			windowClosing: function(e) { finish("CLOSED", ""); },
			windowOpened: none, windowClosed: none, windowIconified: none,
			windowDeiconified: none, windowActivated: none, windowDeactivated: none
		}));
		dlg.setContentPane(root);
		dlg.pack();
		if (dlg.getWidth() < this.MIN_W) dlg.setSize(this.MIN_W, dlg.getHeight());
		return T;
	},

	// THE MENU'S CRASH MARKER GOES AS THIS WINDOW OPENS. The menu writes it before
	// a program starts and deletes it when the program returns (MarkerPath in the
	// launcher, whose path this hand-copies), but quitting Fiji while this window
	// is up never returns, and the next launch offered to resume a program that
	// had finished. Its work is done once this window is up, so nothing is lost.
	clearMarker: function() {
		try {
			var f = new Packages.java.io.File("" + Packages.ij.IJ.getDirectory("temp") + "FluoroMAP running.txt");
			if (f.exists()) f["delete"]();
		} catch (e) {
		}
	},

	// The message as the next program shows it: the spec's carry when it gives
	// one; otherwise the title, then the body as a window with a Proceed shows
	// it, then the notes after a gap
	carried: function(spec, goes) {
		if (typeof spec.carry === "string") return spec.carry;
		var text = this.str(spec.title) + "\n" + this.bodyFor(spec, goes);
		if (this.str(spec.notes) != "") text = text + "\n \n" + this.str(spec.notes);
		return text;
	},

	// Straight on: the step's id for the menu and the message for the next
	// program, and no window. Null when this run is not one that goes straight on
	straightOn: function(spec, H) {
		if (H == null || H.straight !== true) return null;
		var goes = this.target(spec, H);
		if (goes == null) return null;
		var ij = Packages.ij;
		ij.IJ.setProperty(this.CARRY_KEY, this.carried(spec, goes));
		ij.IJ.setProperty(this.PROCEED_KEY, "" + goes.id);
		return "straight\nproceed=" + goes.id;
	},

	// A repeat's step: the whole message for the closing report and REPEAT_DONE
	// for the menu, and no window. Null when no repeat runs, or under noProceed
	repeatOn: function(spec) {
		var ij = Packages.ij;
		if (ij.IJ.getProperty(this.REPEAT_KEY) == null) return null;
		if (spec.noProceed === true) return null;
		var text = this.str(spec.title) + "\n" + this.bodyFor(spec, {});
		if (this.str(spec.notes) != "") text = text + "\n \n" + this.str(spec.notes);
		ij.IJ.setProperty(this.CARRY_KEY, text);
		ij.IJ.setProperty(this.PROCEED_KEY, this.REPEAT_DONE);
		return "straight\nproceed=" + this.REPEAT_DONE;
	},

	// Built, shown and taken down on the event thread; the macro's thread waits
	// on the latch meanwhile, as SmartRound.run's does
	show: function(spec) {
		if (this.str(spec.scripted) != "") return this.str(spec.scripted);
		if (Packages.java.awt.GraphicsEnvironment.isHeadless()) return "HEADLESS";
		this.clearMarker();
		var repeat = this.repeatOn(spec);
		if (repeat != null) return repeat;
		var sw = Packages.javax.swing;
		var H = this.handoff();
		var straight = this.straightOn(spec, H);
		if (straight != null) return straight;
		var self = this;
		var box = { T: null };
		sw.SwingUtilities.invokeAndWait(new Packages.java.lang.Runnable({ run: function() {
			var T = self.build(spec, H);
			box.T = T;
			// Centered across the usable screen, a third of the way down
			var area = Packages.java.awt.GraphicsEnvironment.getLocalGraphicsEnvironment().getMaximumWindowBounds();
			var x = area.x + Math.max(0, Math.floor((area.width - T.dialog.getWidth()) / 2));
			var y = area.y + Math.max(0, Math.floor((area.height - T.dialog.getHeight()) / 3));
			T.dialog.setLocation(x, y);
			T.dialog.setVisible(true);
			// A run can take hours and the operator may be in another program: on
			// Windows toFront alone only flashes the taskbar button
			T.dialog.setAlwaysOnTop(true);
			T.dialog.toFront();
			T.dialog.setAlwaysOnTop(false);
			T.buttons.first.requestFocusInWindow();
		} }));
		var T = box.T;
		try {
			T.latch.await();
		} catch (e) {
			// The macro was aborted while the window was up
			T.reply.compareAndSet(null, "CLOSED");
		}
		var dlg = T.dialog;
		sw.SwingUtilities.invokeLater(new Packages.java.lang.Runnable({ run: function() { dlg.dispose(); } }));
		var answer = T.reply.get();
		if (answer == null) answer = "CLOSED";
		return "" + answer;
	}
};
