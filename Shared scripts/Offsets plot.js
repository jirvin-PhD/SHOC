// Copyright (C) 2026 University of Rochester
// Licensed under the GNU General Public License v3.0 or later; see LICENSE.txt.
//
// The offsets plot, the program's central
// picture: drawn here and nowhere else, so its design changes in this one
// file. Every window that shows it and every run that saves it goes through
// OffsetsWindows.plotImage, which calls OffsetsPlot.image.
//
// Loaded by both programs ahead of Offsets windows.js, the two as one script.
//
//   OffsetsPlot.image(spec, s)   the plot as a BufferedImage at scale s (1 for
//                                the saved picture), drawn with Java2D
//   OffsetsPlot.size()           [width, height] at scale 1, for the window's fit
//
// Panel B: one point per image, each channel in its
// own colour and shape, the median a cross, y down as in the image, one pair
// of axes for every channel at equal scale, the reference an open square at
// 0, 0. A point is the image's sub-pixel estimate of the shift that aligns the
// channel, with the summary's sign: +x moves the channel right, +y down.
// Apply offset's offsets are rings, the shift about to be applied. No heading
// and no caption: the title bar and the legend say it.
//
// THE SPEC, one JavaScript object literal (the windows' spec, which carries more):
//   kind       random, calculate or apply
//   reference  the reference channel's words
//   images     how many images the points are over, 0 for none. A channel
//              aligned in fewer has its own count in the legend
//   channels   [ { c, label, xs, ys, mx, my, wx, wy, n }, ... ]: the channel's
//              number, its words, the points, their sub-pixel median, the
//              whole pixels applied or saved (Apply offset's: the offset moved
//              by, to the sub-pixel in Sub-pixel), and how many points
//              (0 for none).
//              Apply offset's channels have points only when its offsets came
//              from a saved folder holding the log of the run that calculated them
// A channel's colour and shape go by its number (COLOURS, SHAPES).
//
// ES5 for both engines (rulebook, Which JavaScript engine answers): var only,
// Packages.* names, Color(int), and every drawString coordinate an int (x | 0).

var OffsetsPlot = {
	INK: 0x1A1A1A,
	SOFT: 0x505050,
	GRID: 0xE6E6E6,
	AXIS: 0xBDBDBD,

	// Channel k's colour and shape, by its number: the Okabe-Ito colours, which
	// stay apart for the common colour blindness, and a shape each as well
	COLOURS: [0x0072B2, 0xD55E00, 0xCC79A7, 0x009E73, 0xE69F00, 0x56B4E9, 0x7F4F24],
	SHAPES: ["circle", "triangle", "square", "diamond", "circle", "triangle", "square"],

	// The plot's box, px at scale 1, the margins round it, and the legend's width
	BOX: 400,
	LEFT: 64,
	TOP: 20,
	GAP: 28,
	LEGEND_W: 300,
	BELOW: 50,

	size: function() {
		return [this.LEFT + this.BOX + this.GAP + this.LEGEND_W + 16, this.TOP + this.BOX + this.BELOW];
	},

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
	colour: function(c) { return this.COLOURS[(Math.max(1, c) - 1) % this.COLOURS.length]; },
	shape: function(c) { return this.SHAPES[(Math.max(1, c) - 1) % this.SHAPES.length]; },
	// A number as the plot shows it: "-1.25", "0", "2.1"
	num: function(v, dec) {
		var s = (+v).toFixed(dec);
		if (s.indexOf(".") >= 0) s = s.replace(/0+$/, "").replace(/\.$/, "");
		if (s == "-0") s = "0";
		return s;
	},
	// The number a tick shows, with a true minus sign
	tick: function(v) { return ("" + v).replace("-", "\u2212"); },

	// The axes' range, whole pixels: every point, median and offset and the
	// reference's 0, 0, a pixel to spare, at least four pixels across, the same
	// span on both axes so a pixel is as long in x as in y
	range: function(spec) {
		var lo = [0, 0], hi = [0, 0];
		var take = function(x, y) {
			if (isNaN(x) || isNaN(y)) return;
			lo[0] = Math.min(lo[0], x); hi[0] = Math.max(hi[0], x);
			lo[1] = Math.min(lo[1], y); hi[1] = Math.max(hi[1], y);
		};
		var chans = spec.channels ? spec.channels : [];
		for (var i = 0; i < chans.length; i++) {
			var C = chans[i];
			for (var k = 0; k < C.xs.length; k++) take(+C.xs[k], +C.ys[k]);
			if (C.n > 0) take(+C.mx, +C.my);
			if (C.n > 0 || spec.kind == "apply") take(+C.wx, +C.wy);
		}
		var x0 = Math.floor(lo[0]) - 1, x1 = Math.ceil(hi[0]) + 1;
		var y0 = Math.floor(lo[1]) - 1, y1 = Math.ceil(hi[1]) + 1;
		var span = Math.max(4, x1 - x0, y1 - y0);
		var padX = span - (x1 - x0), padY = span - (y1 - y0);
		x0 = x0 - Math.floor(padX / 2); x1 = x0 + span;
		y0 = y0 - Math.floor(padY / 2); y1 = y0 + span;
		var step = 1;
		if (span > 12) step = 2;
		if (span > 30) step = 5;
		if (span > 60) step = 10;
		if (span > 150) step = 25;
		return { x0: x0, x1: x1, y0: y0, y1: y1, span: span, step: step };
	},

	// A channel's mark: filled, the point's size or the legend's
	mark: function(g, kind, x, y, r) {
		var awt = Packages.java.awt;
		var xi = Math.round(x), yi = Math.round(y), ri = Math.max(2, Math.round(r));
		if (kind == "triangle") {
			var p = new awt.Polygon();
			p.addPoint(xi | 0, (yi - ri - 1) | 0);
			p.addPoint((xi + ri + 1) | 0, (yi + ri) | 0);
			p.addPoint((xi - ri - 1) | 0, (yi + ri) | 0);
			g.fillPolygon(p);
		} else if (kind == "square") {
			g.fillRect((xi - ri + 1) | 0, (yi - ri + 1) | 0, (2 * ri - 1) | 0, (2 * ri - 1) | 0);
		} else if (kind == "diamond") {
			var d = new awt.Polygon();
			d.addPoint(xi | 0, (yi - ri - 1) | 0);
			d.addPoint((xi + ri + 1) | 0, yi | 0);
			d.addPoint(xi | 0, (yi + ri + 1) | 0);
			d.addPoint((xi - ri - 1) | 0, yi | 0);
			g.fillPolygon(d);
		} else {
			g.fillOval((xi - ri) | 0, (yi - ri) | 0, (2 * ri) | 0, (2 * ri) | 0);
		}
	},

	// The median: a cross, white under the colour so it shows over its points
	cross: function(g, x, y, r, rgb, s) {
		var awt = Packages.java.awt;
		var xi = Math.round(x), yi = Math.round(y), ri = Math.round(r);
		g.setColor(new awt.Color(0xFFFFFF));
		g.setStroke(new awt.BasicStroke(4.5 * s));
		g.drawLine((xi - ri) | 0, yi | 0, (xi + ri) | 0, yi | 0);
		g.drawLine(xi | 0, (yi - ri) | 0, xi | 0, (yi + ri) | 0);
		g.setColor(new awt.Color(rgb));
		g.setStroke(new awt.BasicStroke(2.2 * s));
		g.drawLine((xi - ri) | 0, yi | 0, (xi + ri) | 0, yi | 0);
		g.drawLine(xi | 0, (yi - ri) | 0, xi | 0, (yi + ri) | 0);
	},

	// Apply offset's offset: a ring, white under the colour
	ring: function(g, x, y, r, rgb, s) {
		var awt = Packages.java.awt;
		var xi = Math.round(x), yi = Math.round(y), ri = Math.round(r);
		g.setColor(new awt.Color(0xFFFFFF));
		g.setStroke(new awt.BasicStroke(4.5 * s));
		g.drawOval((xi - ri) | 0, (yi - ri) | 0, (2 * ri) | 0, (2 * ri) | 0);
		g.setColor(new awt.Color(rgb));
		g.setStroke(new awt.BasicStroke(2.4 * s));
		g.drawOval((xi - ri) | 0, (yi - ri) | 0, (2 * ri) | 0, (2 * ri) | 0);
	},

	refMark: function(g, x, y, r, s) {
		var awt = Packages.java.awt;
		var xi = Math.round(x), yi = Math.round(y), ri = Math.round(r);
		g.setColor(new awt.Color(this.INK));
		g.setStroke(new awt.BasicStroke(1.4 * s));
		g.drawRect((xi - ri) | 0, (yi - ri) | 0, (2 * ri) | 0, (2 * ri) | 0);
	},

	text: function(g, s, x, y, font, rgb, anchor) {
		var awt = Packages.java.awt;
		g.setFont(font);
		g.setColor(new awt.Color(rgb));
		var w = g.getFontMetrics().stringWidth("" + s);
		var xx = x;
		if (anchor == "middle") xx = x - w / 2;
		if (anchor == "end") xx = x - w;
		g.drawString("" + s, Math.round(xx) | 0, Math.round(y) | 0);
		return w;
	},

	// Lines of words no wider than w, at the font g has
	wrap: function(g, s, w) {
		var words = this.str(s).split(" ");
		var out = [], cur = "";
		var fm = g.getFontMetrics();
		for (var i = 0; i < words.length; i++) {
			var t = (cur == "") ? words[i] : cur + " " + words[i];
			if (cur != "" && fm.stringWidth(t) > w) { out.push(cur); cur = words[i]; }
			else cur = t;
		}
		if (cur != "") out.push(cur);
		return out;
	},

	// A channel's words in the legend: its median, and the images it is over
	// when they are not all of them
	legendWords: function(spec, C) {
		if (spec.kind == "apply") return "Moved by x " + this.num(C.wx, 3) + ", y " + this.num(C.wy, 3) + " px";
		if (C.n < 1) return "Not aligned";
		var out = (C.n == 1 ? "x " : "Median x ") + this.num(C.mx, 2) + ", y " + this.num(C.my, 2) + " px";
		if (+spec.images > C.n) out = out + ", " + C.n + " of " + (+spec.images) + " images";
		return out;
	},

	image: function(spec, sIn) {
		var awt = Packages.java.awt;
		var s = (sIn > 0) ? sIn : 1;
		var R = this.range(spec);
		var box = Math.round(this.BOX * s);
		var left = Math.round(this.LEFT * s), top = Math.round(this.TOP * s);
		var legX = left + box + Math.round(this.GAP * s);
		var W = legX + Math.round(this.LEGEND_W * s) + Math.round(16 * s);
		var H = top + box + Math.round(this.BELOW * s);
		var img = new awt.image.BufferedImage(W | 0, H | 0, awt.image.BufferedImage.TYPE_INT_RGB);
		var g = img.createGraphics();
		g.setRenderingHint(awt.RenderingHints.KEY_ANTIALIASING, awt.RenderingHints.VALUE_ANTIALIAS_ON);
		g.setRenderingHint(awt.RenderingHints.KEY_TEXT_ANTIALIASING, awt.RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
		g.setColor(new awt.Color(0xFFFFFF));
		g.fillRect(0, 0, W | 0, H | 0);
		var f13 = this.face(awt.Font.PLAIN, Math.round(13 * s));
		var f12 = this.face(awt.Font.PLAIN, Math.round(12 * s));
		var f13b = this.face(awt.Font.BOLD, Math.round(13 * s));
		var per = box / R.span;
		var at = function(vx, vy) { return [left + (vx - R.x0) * per, top + (vy - R.y0) * per]; };

		var t;
		// The grid, a line per step, the zero lines darker
		for (t = Math.ceil(R.x0 / R.step) * R.step; t <= R.x1; t += R.step) {
			var gx = at(t, 0)[0];
			g.setColor(new awt.Color(t == 0 ? this.AXIS : this.GRID));
			g.setStroke(new awt.BasicStroke(t == 0 ? 1.4 * s : 1 * s));
			g.drawLine(Math.round(gx) | 0, top | 0, Math.round(gx) | 0, (top + box) | 0);
			this.text(g, this.tick(t), gx, top + box + Math.round(17 * s), f12, this.SOFT, "middle");
		}
		for (t = Math.ceil(R.y0 / R.step) * R.step; t <= R.y1; t += R.step) {
			var gy = at(0, t)[1];
			g.setColor(new awt.Color(t == 0 ? this.AXIS : this.GRID));
			g.setStroke(new awt.BasicStroke(t == 0 ? 1.4 * s : 1 * s));
			g.drawLine(left | 0, Math.round(gy) | 0, (left + box) | 0, Math.round(gy) | 0);
			this.text(g, this.tick(t), left - Math.round(7 * s), gy + Math.round(4 * s), f12, this.SOFT, "end");
		}
		g.setColor(new awt.Color(this.INK));
		g.setStroke(new awt.BasicStroke(1 * s));
		g.drawRect(left | 0, top | 0, box | 0, box | 0);
		this.text(g, "x, px", left + box / 2, top + box + Math.round(36 * s), f13, this.INK, "middle");
		var old = g.getTransform();
		g.translate(Math.round(18 * s) | 0, Math.round(top + box / 2) | 0);
		g.rotate(-Math.PI / 2);
		this.text(g, "y, px", 0, 0, f13, this.INK, "middle");
		g.setTransform(old);

		// The points, see-through so a cluster shows its weight, then the
		// medians over them, Apply offset's rings, then the reference
		var chans = spec.channels ? spec.channels : [];
		var clip = g.getClip();
		g.setClip(left | 0, top | 0, (box + 1) | 0, (box + 1) | 0);
		var i, k, C, p;
		var anyPoints = false;
		for (i = 0; i < chans.length; i++) {
			C = chans[i];
			if (C.n > 0) anyPoints = true;
			g.setColor(new awt.Color(this.colour(C.c)));
			g.setComposite(awt.AlphaComposite.getInstance(awt.AlphaComposite.SRC_OVER, 0.5));
			for (k = 0; k < C.xs.length; k++) {
				p = at(+C.xs[k], +C.ys[k]);
				this.mark(g, this.shape(C.c), p[0], p[1], 4 * s);
			}
		}
		g.setComposite(awt.AlphaComposite.getInstance(awt.AlphaComposite.SRC_OVER, 1));
		for (i = 0; i < chans.length; i++) {
			C = chans[i];
			if (C.n < 1) continue;
			p = at(+C.mx, +C.my);
			this.cross(g, p[0], p[1], 9 * s, this.colour(C.c), s);
		}
		if (spec.kind == "apply") {
			for (i = 0; i < chans.length; i++) {
				C = chans[i];
				p = at(+C.wx, +C.wy);
				this.ring(g, p[0], p[1], 8 * s, this.colour(C.c), s);
			}
		}
		p = at(0, 0);
		this.refMark(g, p[0], p[1], 5 * s, s);
		g.setClip(clip);

		// The legend: each channel and its words, then what each mark means
		var ly = top + Math.round(8 * s);
		var lw = Math.round((this.LEGEND_W - 22) * s);
		for (i = 0; i < chans.length; i++) {
			C = chans[i];
			g.setColor(new awt.Color(this.colour(C.c)));
			this.mark(g, this.shape(C.c), legX + Math.round(6 * s), ly - Math.round(4 * s), 5 * s);
			this.text(g, C.label, legX + Math.round(20 * s), ly, f13b, this.INK, "start");
			ly += Math.round(17 * s);
			g.setFont(f12);
			var wl = this.wrap(g, this.legendWords(spec, C), lw);
			for (k = 0; k < wl.length; k++) {
				this.text(g, wl[k], legX + Math.round(20 * s), ly, f12, this.SOFT, "start");
				ly += Math.round(15 * s);
			}
			ly += Math.round(10 * s);
		}
		this.refMark(g, legX + Math.round(6 * s), ly - Math.round(4 * s), 5 * s, s);
		this.text(g, this.str(spec.reference), legX + Math.round(20 * s), ly, f13b, this.INK, "start");
		ly += Math.round(17 * s);
		this.text(g, "Reference", legX + Math.round(20 * s), ly, f12, this.SOFT, "start");
		if (anyPoints) {
			ly += Math.round(25 * s);
			this.cross(g, legX + Math.round(6 * s), ly - Math.round(4 * s), 6 * s, this.SOFT, s);
			this.text(g, +spec.images > 1 ? "Median" : "Shift measured", legX + Math.round(20 * s), ly, f12, this.SOFT, "start");
		}
		if (spec.kind == "apply") {
			ly += Math.round(25 * s);
			this.ring(g, legX + Math.round(6 * s), ly - Math.round(4 * s), 5 * s, this.SOFT, s);
			this.text(g, "Offset applied", legX + Math.round(20 * s), ly, f12, this.SOFT, "start");
		}
		g.dispose();
		return img;
	}
};
