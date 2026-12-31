// Copyright (C) 2026 University of Rochester
// Licensed under the GNU General Public License v3.0 or later; see LICENSE.txt.
//
//////////////////////////////////////////////////////////////////////////////
// IMAGE AGREEMENT - the many-images check of every image's acquisition
// against the representative image's.
// FluoroMAP's format, ported from FluoroMAP Codebase/1 ROI selection/Image
// agreement.js: only what the representative states is offered, an image
// that states none of a field is never a disagreement, every disagreeing
// row opens on Exclude with Keep beside it, the total counts an image once,
// View shows the images with the differing cells marked, and the
// representative is never excluded.
//
// READ BY Image metadata.js (ImageMetadata.read, its acq
// fields), so any file type works: a vendor's file through Bio-Formats, an
// ImageJ TIFF through its own Info, by the same rules.
//
// Evaluated after Options sheet.js and Image metadata.js, with one call
// appended. ES5 that Rhino and Nashorn both run, pure ASCII; evaluated bare
// it runs nothing.
//
// THE SETTINGS (KEYS, in the order the windows show them):
//   identity   each channel's name, excitation, emission, light source wavelength
//   cube       each channel's filter cube (the vendor's key alone: CZI Reflector,
//              ND2 FilterChanger(DM) and Turret, OIB ExcitationDM Name)
//   exposure   each channel's exposure, ms (a CZI's from its own channel list)
//   light      each channel's light attenuation
//   gain       each channel's detector gain and offset
//   pinhole    each channel's pinhole, um
//   objective  the objective's model
//   pixel      the pixel size, x and y, um
// TICKED to start: the ones that move a channel. Exposure, light,
// gain and pinhole change brightness only, so they are offered unticked.
// Numbers agree within TOL of the larger, wavelengths to the nearest nm,
// text exactly. Channel c of an image is the representative's channel c. An
// image with another channel count is not compared: the program skips it,
// and lists it, when it opens it. A setting an image's file states two ways
// (OME and the vendor's key, or the calibration and the Info) is not stated
// for it, as Image metadata.js leaves it, and the record counts such images.
//
// Tables keyed by image are Java maps, not script objects: on Nashorn 15.6 a
// script object past 511 keys, built again with the same keys and each read
// before it is set, reads keys not yet set.
//
// THE CALLS
//   offer(path, series)  "OK", then "<section>\t<key>\t<head>\t<text>\t<1|0>"
//     per key the representative states (1 ticked to start), then
//     "route\t<route>", and "conflicts\t<what>" when its file states a
//     setting two ways (that setting not stated, so not offered);
//     "ERROR|<why>" when it cannot be read
//   readChunk(listPath, recsPath, from, count)  lines from..from+count-1 of the
//     list ("<index>\t<path>\t<series>\t<name>", and a fifth field, why, for an
//     image not to be read, which is recorded unread with that why and never
//     opened) read and appended to recsPath, one record line each (HEAD);
//     answers "OK|<read>|<unread>"
//   judge(listPath, recsPath, repIndex, repPath, keysCsv, membersPath,
//     viewPath, rowsPath)  every image against the representative; answers
//     "OK|<compared>|<unread>|<other channel count>|<compared with a setting
//     its file states two ways>", then a line per row
//   decide(membersPath, answer, outPath)  each named image's fate:
//     "<index>\t<1 excluded|0 kept>\t<reasons>" per line; "OK|<excluded>|<kept>"
//   review(spec)  the Image exclusion window (below)
//////////////////////////////////////////////////////////////////////////////

var ImageAgreement = {
	TOL: 0.01,
	// The micron sign built at run time, so this file stays plain ASCII
	UM: String.fromCharCode(181) + "m",
	DOT: "  " + String.fromCharCode(183) + "  ",
	KEYS: ["identity", "cube", "exposure", "light", "gain", "pinhole", "objective", "pixel"],
	HEADS: { identity: "Channel identity", cube: "Filter cube", exposure: "Exposure", light: "Light level",
		gain: "Detector gain and offset", pinhole: "Pinhole", objective: "Objective", pixel: "Pixel calibration" },
	TICKED: { identity: true, cube: true, objective: true, pixel: true },
	CHANNEL_KEYS: { identity: true, cube: true, exposure: true, light: true, gain: true, pinhole: true },
	HEAD: ["Index", "Error", "Route", "Channels", "Name", "Excitation", "Emission", "LightWavelength", "Cube", "Exposure",
		"Light", "Gain", "Offset", "Pinhole", "Objective", "PixelX", "PixelY", "Conflicts"],
	PER_CHANNEL: { Name: true, Excitation: true, Emission: true, LightWavelength: true, Cube: true, Exposure: true,
		Light: true, Gain: true, Offset: true, Pinhole: true },
	PER_TEXT: { Name: true, Cube: true },
	// The fields behind a channel key, and how each compares
	FIELDS_OF: {
		identity: [["Name", "text"], ["Excitation", "nm"], ["Emission", "nm"], ["LightWavelength", "nm"]],
		cube: [["Cube", "text"]], exposure: [["Exposure", "num"]], light: [["Light", "num"]],
		gain: [["Gain", "num"], ["Offset", "num"]], pinhole: [["Pinhole", "num"]]
	},

	// ================= text and files =================

	str: function(v) { return (v === null || v === undefined) ? "" : ("" + v); },
	// A value as a record line holds it: no tab, line break or bar (the bar
	// joins a channel's values), trimmed
	clean: function(v) {
		return this.str(v).replace(/[\r\n\t]+/g, " ").replace(/\|/g, "/").replace(/^\s+|\s+$/g, "");
	},
	numText: function(n) {
		if (n === null || n === undefined || n === "") return "";
		var x = Number(n);
		return isNaN(x) ? "" : ("" + x);
	},
	readText: function(p) {
		var f = new Packages.java.io.File(p);
		if (!f.exists()) return "";
		return "" + new Packages.java.lang.String(Packages.java.nio.file.Files.readAllBytes(f.toPath()), "UTF-8");
	},
	writeText: function(p, text, append) {
		var w = new Packages.java.io.OutputStreamWriter(new Packages.java.io.FileOutputStream(p, append === true), "UTF-8");
		w.write(text);
		w.close();
	},
	lines: function(text) {
		var out = [];
		var parts = ("" + text).replace(/\r/g, "").split("\n");
		for (var i = 0; i < parts.length; i++) if (parts[i] != "") out.push(parts[i]);
		return out;
	},

	// ================= one image's record =================

	blank: function() {
		var rec = {};
		for (var i = 0; i < this.HEAD.length; i++) rec[this.HEAD[i]] = this.PER_CHANNEL[this.HEAD[i]] ? [] : "";
		return rec;
	},
	// THE FIELDS OF ONE IMAGE, by Image metadata.js: per channel as text, "" for
	// a channel that states none; Error the reader's why when it read nothing
	record: function(path, series) {
		var rec = this.blank();
		var M = ImageMetadata.read(path, series);
		if (!M.ok || !M.acq) {
			rec.Error = this.clean(M.why);
			if (rec.Error == "") rec.Error = "nothing read";
			return rec;
		}
		var Q = M.acq;
		var nc = Number(M.channels);
		if (!(nc >= 0)) nc = 0;
		rec.Route = this.clean(M.route);
		rec.Channels = "" + nc;
		var from = { Name: Q.names, Excitation: Q.excitation, Emission: Q.emission, LightWavelength: Q.lightWl, Cube: Q.cube,
			Exposure: Q.exposure, Light: Q.light, Gain: Q.gain, Offset: Q.offset, Pinhole: Q.pinhole };
		for (var h in this.PER_CHANNEL) {
			var vals = from[h], out = [];
			for (var c = 0; c < nc; c++) {
				var v = (vals && c < vals.length) ? vals[c] : null;
				out.push(this.PER_TEXT[h] ? this.clean(v) : this.numText(v));
			}
			rec[h] = out;
		}
		rec.Objective = this.clean(Q.objective);
		rec.PixelX = this.numText(Q.px);
		rec.PixelY = this.numText(Q.py);
		// What the file states two ways, Image metadata.js's and the check's own
		var cf = [];
		var lists = [M.conflicts, Q.conflicts];
		for (var l = 0; l < lists.length; l++) {
			if (!lists[l]) continue;
			for (var q = 0; q < lists[l].length; q++) cf.push(this.clean(lists[l][q]));
		}
		rec.Conflicts = cf.join(" / ");
		return rec;
	},
	toLine: function(rec) {
		var out = [];
		for (var i = 0; i < this.HEAD.length; i++) {
			var h = this.HEAD[i];
			out.push(this.PER_CHANNEL[h] ? rec[h].join("|") : this.clean(rec[h]));
		}
		return out.join("\t");
	},
	fromLine: function(line) {
		var c = ("" + line).split("\t");
		var rec = this.blank();
		for (var i = 0; i < this.HEAD.length; i++) {
			var h = this.HEAD[i];
			var v = (i < c.length) ? c[i] : "";
			rec[h] = this.PER_CHANNEL[h] ? v.split("|") : v;
		}
		// A channel field holds exactly one value per channel
		var nc = parseInt(rec.Channels, 10);
		if (isNaN(nc)) nc = 0;
		for (var h2 in this.PER_CHANNEL) {
			var a = rec[h2];
			if (nc == 0) a = [];
			while (a.length < nc) a.push("");
			if (a.length > nc) a.length = nc;
			rec[h2] = a;
		}
		return rec;
	},

	// ================= what is stated, and its words =================

	// A number for the window: four significant figures, no trailing zeros
	show: function(v) {
		var s = this.str(v);
		var n = Number(s);
		if (s == "" || isNaN(n)) return s;
		if (Math.abs(n) >= 10000) return "" + Math.round(n);
		var t = n.toPrecision(4);
		if (t.indexOf("e") >= 0) return "" + n;
		if (t.indexOf(".") >= 0) t = t.replace(/0+$/, "").replace(/\.$/, "");
		return t;
	},
	// A channel's value of key k, for the window; "" when it states none
	value: function(rec, k, c) {
		var at = function(field) { return (c < rec[field].length) ? rec[field][c] : ""; };
		if (k == "exposure") {
			var e = at("Exposure");
			return (e == "") ? "" : this.show(e) + " ms";
		}
		if (k == "light") return this.show(at("Light"));
		if (k == "gain") {
			var g = at("Gain"), o = at("Offset");
			if (g == "" && o == "") return "";
			if (o == "") return "gain " + this.show(g);
			if (g == "") return "offset " + this.show(o);
			return "gain " + this.show(g) + ", offset " + this.show(o);
		}
		if (k == "pinhole") {
			var p = at("Pinhole");
			return (p == "") ? "" : this.show(p) + " " + this.UM;
		}
		if (k == "cube") return at("Cube");
		if (k == "identity") {
			var nm = at("Name"), ex = at("Excitation"), em = at("Emission"), lw = at("LightWavelength");
			var wl = "";
			var nmOf = function(v) { return isNaN(Number(v)) ? v : "" + Math.round(Number(v)); };
			if (ex != "" && em != "") wl = nmOf(ex) + " / " + nmOf(em) + " nm";
			else if (ex != "") wl = nmOf(ex) + " nm";
			else if (em != "") wl = nmOf(em) + " nm";
			// The light source's wavelength is compared too, so it is shown
			if (lw != "") wl = (wl == "") ? nmOf(lw) + " nm" : wl + ", light source " + nmOf(lw) + " nm";
			if (nm != "" && wl != "") return nm + ", " + wl;
			return (nm != "") ? nm : wl;
		}
		return "";
	},
	// A whole-image key's value, for the window
	whole: function(rec, k) {
		if (k == "objective") return rec.Objective;
		if (k == "pixel") {
			if (rec.PixelX == "" && rec.PixelY == "") return "";
			var x = this.show(rec.PixelX), y = this.show(rec.PixelY);
			if (x == "") return "y " + y + " " + this.UM + " per pixel";
			if (y == "") return "x " + x + " " + this.UM + " per pixel";
			if (!this.near(rec.PixelX, rec.PixelY)) return x + " x " + y + " " + this.UM + " per pixel";
			return x + " " + this.UM + " per pixel";
		}
		return "";
	},
	channelCount: function(rec) {
		var nc = parseInt(rec.Channels, 10);
		return isNaN(nc) ? 0 : nc;
	},
	// What the representative states for key k, in the window's words; "" when
	// it states nothing the key could compare
	stated: function(rec, k) {
		if (!this.CHANNEL_KEYS[k]) return this.whole(rec, k);
		var parts = [];
		for (var c = 0; c < this.channelCount(rec); c++) {
			var v = this.value(rec, k, c);
			if (v != "") parts.push("Ch" + (c + 1) + " " + v);
		}
		return parts.join(this.DOT);
	},
	offer: function(path, series) {
		var rec = this.record(path, series);
		if (rec.Error != "") return "ERROR|" + rec.Error;
		var out = ["OK"];
		for (var i = 0; i < this.KEYS.length; i++) {
			var k = this.KEYS[i];
			var text = this.stated(rec, k);
			if (text == "") continue;
			out.push((this.CHANNEL_KEYS[k] ? "Channel settings" : "General settings") + "\t" + k + "\t" + this.HEADS[k] + "\t"
				+ text.replace(/[\t\r\n]+/g, " ") + "\t" + (this.TICKED[k] ? "1" : "0"));
		}
		out.push("route\t" + rec.Route);
		if (rec.Conflicts != "") out.push("conflicts\t" + rec.Conflicts);
		return out.join("\n");
	},

	// ================= reading every image =================

	readChunk: function(listPath, recsPath, from, count) {
		var ls = this.lines(this.readText(listPath));
		var to = Math.min(ls.length, from + count);
		var got = [], nFail = 0;
		for (var i = from; i < to; i++) {
			var p = ls[i].split("\t");
			if (p.length < 3) continue;
			var rec;
			if (p.length > 4 && this.clean(p[4]) != "") {
				rec = this.blank();
				rec.Error = this.clean(p[4]);
			} else {
				try {
					rec = this.record(p[1], parseInt(p[2], 10));
				} catch (e) {
					rec = this.blank();
					rec.Error = this.clean("" + e);
					if (rec.Error == "") rec.Error = "nothing read";
				}
			}
			rec.Index = p[0];
			if (rec.Error != "") nFail++;
			got.push(this.toLine(rec));
		}
		if (got.length > 0) this.writeText(recsPath, got.join("\n") + "\n", true);
		return "OK|" + (to - from) + "|" + nFail;
	},

	// ================= the comparison =================

	near: function(a, b) {
		var x = Number(a), y = Number(b);
		if (isNaN(x) || isNaN(y)) return ("" + a) == ("" + b);
		if (x == y) return true;
		return Math.abs(x - y) <= this.TOL * Math.max(Math.abs(x), Math.abs(y));
	},
	sameNm: function(a, b) {
		var x = Number(a), y = Number(b);
		if (isNaN(x) || isNaN(y)) return ("" + a) == ("" + b);
		return Math.round(x) == Math.round(y);
	},
	// One field: 1 agrees, 0 differs, -1 the image states none, 2 the
	// representative states none (not compared)
	one: function(rep, file, how) {
		if (rep == "") return 2;
		if (file == "") return -1;
		if (how == "text") return (rep == file) ? 1 : 0;
		if (how == "nm") return this.sameNm(rep, file) ? 1 : 0;
		return this.near(rep, file) ? 1 : 0;
	},
	// Key k for one image: { state: 1 agrees, 0 differs, -1 states none, 2 not
	// compared; diff: the channels that differ }. Differs wins over none
	compare: function(rep, rec, k) {
		var res = { state: 2, diff: [] };
		var states = [];
		if (this.CHANNEL_KEYS[k]) {
			var fs = this.FIELDS_OF[k];
			for (var c = 0; c < this.channelCount(rep); c++) {
				var chDiff = false;
				for (var j = 0; j < fs.length; j++) {
					var rv = (c < rep[fs[j][0]].length) ? rep[fs[j][0]][c] : "";
					var fv = (c < rec[fs[j][0]].length) ? rec[fs[j][0]][c] : "";
					var s = this.one(rv, fv, fs[j][1]);
					states.push(s);
					if (s == 0) chDiff = true;
				}
				if (chDiff) res.diff.push(c);
			}
		} else if (k == "objective") {
			states.push(this.one(rep.Objective, rec.Objective, "text"));
		} else if (k == "pixel") {
			states.push(this.one(rep.PixelX, rec.PixelX, "num"));
			states.push(this.one(rep.PixelY, rec.PixelY, "num"));
		}
		var any = function(v) { for (var q = 0; q < states.length; q++) if (states[q] == v) return true; return false; };
		if (any(0)) res.state = 0;
		else if (any(-1)) res.state = -1;
		else if (any(1)) res.state = 1;
		return res;
	},
	chanWords: function(diff) {
		var names = [];
		for (var i = 0; i < diff.length; i++) names.push("Ch" + (diff[i] + 1));
		return names.join(", ");
	},
	// One row's sentence: what differs, against the representative's value
	sentence: function(rep, k, recs, diffs) {
		var repName = "the representative image";
		var joinWords = function(a) {
			if (a.length <= 1) return a.join("");
			return a.slice(0, a.length - 1).join(", ") + " and " + a[a.length - 1];
		};
		var orWords = function(a) {
			var b = a.slice(0, 3);
			var t = (b.length <= 1) ? b.join("") : b.slice(0, b.length - 1).join(", ") + " or " + b[b.length - 1];
			if (a.length > 3) t = t + " among others";
			return t;
		};
		if (this.CHANNEL_KEYS[k]) {
			var chans = [];
			for (var i = 0; i < diffs.length; i++) for (var j = 0; j < diffs[i].length; j++) {
				if (chans.indexOf(diffs[i][j]) < 0) chans.push(diffs[i][j]);
			}
			chans.sort(function(a, b) { return a - b; });
			if (chans.length != 1) {
				var names = [];
				for (var n = 0; n < chans.length; n++) names.push("Ch" + (chans[n] + 1));
				return joinWords(names) + " differ";
			}
			var c = chans[0];
			var vals = [];
			for (var r = 0; r < recs.length; r++) {
				var v = this.value(recs[r], k, c);
				if (v != "" && vals.indexOf(v) < 0) vals.push(v);
			}
			var word = (k == "identity" || k == "cube");
			return "Ch" + (c + 1) + (word ? " is " : " at ") + orWords(vals) + ", not " + this.value(rep, k, c);
		}
		var ws = [];
		for (var w = 0; w < recs.length; w++) {
			var wv = this.whole(recs[w], k);
			if (wv != "" && ws.indexOf(wv) < 0) ws.push(wv);
		}
		var repV = this.whole(rep, k);
		if (k == "objective") {
			if (ws.length == 1) return "Taken with " + ws[0] + ", not " + repV;
			return "Taken with " + ws.length + " other objectives, not " + repV;
		}
		return orWords(ws) + ", not " + repV;
	},
	// THE COMPARISON. The list names each image ("<index>\t<path>\t<series>\t
	// <name>"), recsPath holds their records (readChunk). The representative
	// is the list's repIndex, or read from repPath when the list does not hold
	// it, and is never judged against itself. Writes, tab-separated:
	//   membersPath  "<key>\t<index>\t<channels that differ>", one per image a row names
	//   viewPath     "<key>\tH\t<column>..."   the View table's columns
	//                "<key>\tR\t<value>..."    the representative's
	//                "<key>\tI\t<index>\t<name>\t<d|s>:<value>..."
	//   rowsPath     "<key>\t<head>\t<sentence>\t<images>", one per row
	// and answers "OK|<compared>|<unread>|<other channel count>" then the rows'
	// lines; "ERROR|<why>" when the representative cannot be read
	judge: function(listPath, recsPath, repIndex, repPath, keysCsv, membersPath, viewPath, rowsPath) {
		var keys = ("" + keysCsv).split(",");
		var names = new Packages.java.util.HashMap();
		var ll = this.lines(this.readText(listPath));
		for (var a = 0; a < ll.length; a++) {
			var lp = ll[a].split("\t");
			if (lp.length >= 4) names.put("" + lp[0], "" + lp[3]);
		}
		var recs = [];
		var rep = null;
		var rl = this.lines(this.readText(recsPath));
		for (var b = 0; b < rl.length; b++) {
			var rec0 = this.fromLine(rl[b]);
			if (rec0.Index == "" + repIndex) rep = rec0;
			else recs.push(rec0);
		}
		if (rep === null) rep = this.record(repPath, 0);
		if (rep.Error != "") return "ERROR|" + rep.Error;
		var nRep = this.channelCount(rep);
		var nCompared = 0, nUnread = 0, nOther = 0, nConflicted = 0;
		var judged = [];
		for (var i = 0; i < recs.length; i++) {
			if (recs[i].Error != "") { nUnread++; continue; }
			if (this.channelCount(recs[i]) != nRep) { nOther++; continue; }
			nCompared++;
			if (recs[i].Conflicts != "") nConflicted++;
			judged.push(recs[i]);
		}
		var members = [], view = [], rows = [];
		for (var ki = 0; ki < this.KEYS.length; ki++) {
			var k = this.KEYS[ki];
			if (keys.indexOf(k) < 0) continue;
			if (this.stated(rep, k) == "") continue;
			var keep = [], keepDiffs = [];
			for (var j = 0; j < judged.length; j++) {
				var res = this.compare(rep, judged[j], k);
				if (res.state != 0) continue;
				keep.push(judged[j]);
				keepDiffs.push(res.diff);
			}
			if (keep.length == 0) continue;
			rows.push(k + "\t" + this.HEADS[k] + "\t" + this.sentence(rep, k, keep, keepDiffs) + "\t" + keep.length);
			// The View table: a column per channel the representative states, or one
			var cols = [], heads = [], repVals = [];
			if (this.CHANNEL_KEYS[k]) {
				for (var q = 0; q < nRep; q++) {
					if (this.value(rep, k, q) == "") continue;
					cols.push(q);
					heads.push("Ch" + (q + 1));
					repVals.push(this.value(rep, k, q));
				}
			} else {
				heads.push(this.HEADS[k]);
				repVals.push(this.whole(rep, k));
			}
			view.push(k + "\tH\t" + heads.join("\t"));
			view.push(k + "\tR\t" + repVals.join("\t"));
			for (var m = 0; m < keep.length; m++) {
				var nm = names.get("" + keep[m].Index);
				nm = (nm === null || nm === undefined) ? "image " + keep[m].Index : "" + nm;
				members.push(k + "\t" + keep[m].Index + "\t" + this.chanWords(keepDiffs[m]));
				var row = [k, "I", keep[m].Index, nm];
				if (cols.length > 0) {
					for (var x = 0; x < cols.length; x++) {
						var fv = this.value(keep[m], k, cols[x]);
						var d = keepDiffs[m].indexOf(cols[x]) >= 0;
						row.push((d ? "d:" : "s:") + (fv == "" ? "not stated" : fv));
					}
				} else {
					var wv = this.whole(keep[m], k);
					row.push("d:" + (wv == "" ? "not stated" : wv));
				}
				view.push(row.join("\t"));
			}
		}
		var nl = function(a) { return a.join("\n") + (a.length ? "\n" : ""); };
		this.writeText(membersPath, nl(members));
		this.writeText(viewPath, nl(view));
		this.writeText(rowsPath, nl(rows));
		return ["OK|" + nCompared + "|" + nUnread + "|" + nOther + "|" + nConflicted].concat(rows).join("\n");
	},
	// EACH NAMED IMAGE'S FATE from the window's answer ("<key>=keep|exclude"
	// lines): excluded when any row naming it was answered exclude, and then
	// its reasons are those rows; kept otherwise, its reasons every row naming
	// it. A reason is the row's head, with the channels that differ. Writes
	// "<index>\t<1|0>\t<reasons>" per image, in the order the rows name them
	decide: function(membersPath, answer, outPath) {
		var ans = {};
		var al = this.lines(answer);
		for (var i = 0; i < al.length; i++) {
			var eq = al[i].indexOf("=");
			if (eq > 0) ans[al[i].substring(0, eq)] = al[i].substring(eq + 1);
		}
		// order: each image as a row first names it; at: its place there
		var order = [], fates = [], at = new Packages.java.util.HashMap();
		var ml = this.lines(this.readText(membersPath));
		for (var j = 0; j < ml.length; j++) {
			var p = ml[j].split("\t");
			if (p.length < 2) continue;
			var k = p[0], idx = "" + p[1];
			var why = this.HEADS[k] ? this.HEADS[k] : k;
			if (p.length >= 3 && p[2] != "") why = why + " (" + p[2] + ")";
			var pos = at.get(idx);
			if (pos === null || pos === undefined) {
				pos = "" + order.length;
				at.put(idx, pos);
				order.push(idx);
				fates.push({ out: false, all: [], ex: [] });
			}
			var F = fates[parseInt("" + pos, 10)];
			F.all.push(why);
			// No answer for a row is Exclude, the answer every row opens on.
			// Keep in any case, as the macro language compares text
			if (("" + (ans[k] === undefined ? "" : ans[k])).toLowerCase() != "keep") {
				F.out = true;
				F.ex.push(why);
			}
		}
		var lines = [], nEx = 0, nKept = 0;
		for (var o = 0; o < order.length; o++) {
			var G = fates[o];
			if (G.out) nEx++;
			else nKept++;
			lines.push(order[o] + "\t" + (G.out ? "1" : "0") + "\t" + (G.out ? G.ex : G.all).join(" and "));
		}
		this.writeText(outPath, lines.join("\n") + (lines.length ? "\n" : ""));
		return "OK|" + nEx + "|" + nKept;
	},

	// ================= the Image exclusion window =================
	//
	// Built on Options sheet.js, evaluated before this file: its look (face,
	// label, sentence, button, heading) and its present(), which shows, waits
	// and answers. THE SPEC:
	//   title      the window's title. No heading in the window repeats it
	//
	//   note       lines at the window's top, "\n" between them
	//   sections   [ { head, note, rows: [ { key, head, text, n } ] } ]; a
	//              section with no row is not drawn
	//   rowsFile   judge's rows file: one section of its rows, under rowsHead
	//              and rowsNote, in place of sections
	//   of         the images checked, each row's "of"
	//   members    the members file: "<key>\t<image index>" per line
	//   view       the view file (judge's format)
	//   scripted   "" for the operator; anything else is the answer
	// Every row opens on Exclude. THE ANSWER: "<key>=keep" or "<key>=exclude"
	// per row, then "button=Continue"; CLOSED when the window was closed;
	// HEADLESS with no screen.
	PICKED: 0xE5F1FB,
	ROW_TEXT_W: 360,

	// Which images each row names, from the members file
	membership: function(path) {
		var out = {};
		var ls = this.lines(this.readText(path));
		for (var i = 0; i < ls.length; i++) {
			var p = ls[i].split("\t");
			if (p.length < 2) continue;
			if (!out[p[0]]) out[p[0]] = [];
			out[p[0]].push(parseInt(p[1], 10));
		}
		return out;
	},
	// The images every row set to Exclude names, each counted once
	excludedCount: function(T) {
		var seen = new Packages.java.util.HashSet(), n = 0;
		for (var i = 0; i < T.rows.length; i++) {
			if (T.choice[i] != 1) continue;
			var ids = T.members[T.rows[i].key] || [];
			for (var j = 0; j < ids.length; j++) {
				if (seen.add("" + ids[j])) n++;
			}
		}
		return n;
	},
	totalText: function(T) {
		var n = this.excludedCount(T);
		if (n == 0) return "No images will be excluded";
		if (n == 1) return "1 image will be excluded";
		return n + " images will be excluded";
	},
	paintChoice: function(b, on) {
		var awt = Packages.java.awt, sw = Packages.javax.swing, O = OptionsSheet;
		b.setBackground(new awt.Color(on ? this.PICKED : O.GREY));
		b.setForeground(new awt.Color(on ? O.BLUE : O.INK));
		b.setBorder(sw.BorderFactory.createCompoundBorder(
			sw.BorderFactory.createLineBorder(new awt.Color(on ? O.BLUE : O.EDGE), on ? 2 : 1),
			on ? sw.BorderFactory.createEmptyBorder(7, 15, 7, 15) : sw.BorderFactory.createEmptyBorder(8, 16, 8, 16)));
	},
	smallButton: function(label) {
		var awt = Packages.java.awt, sw = Packages.javax.swing, O = OptionsSheet;
		var b = new sw.JButton("" + label);
		b.setUI(new sw.plaf.basic.BasicButtonUI());
		b.setFont(O.face(awt.Font.BOLD, 13));
		b.setOpaque(true);
		b.setFocusPainted(false);
		b.setCursor(awt.Cursor.getPredefinedCursor(awt.Cursor.HAND_CURSOR));
		return b;
	},
	place: function(card, comp, x, y, anchor, left, weight, span) {
		var awt = Packages.java.awt;
		var g = new awt.GridBagConstraints();
		g.gridx = x; g.gridy = y; g.gridwidth = span;
		g.anchor = anchor; g.weightx = weight;
		if (span > 1) g.fill = awt.GridBagConstraints.HORIZONTAL;
		g.insets = new awt.Insets(span > 1 ? 0 : 10, left, span > 1 ? 2 : 10, 0);
		card.add(comp, g);
	},
	// Row i's Keep and Exclude, one chosen
	choiceButtons: function(T, i) {
		var awt = Packages.java.awt, sw = Packages.javax.swing;
		var self = this;
		var p = new sw.JPanel(new awt.GridLayout(1, 2, 6, 0));
		p.setOpaque(false);
		var pair = [];
		var press = function(k) {
			return new awt.event.ActionListener({ actionPerformed: function(e) {
				if (T.answer != null) return;
				T.choice[i] = k;
				self.paintChoice(pair[0], k == 0);
				self.paintChoice(pair[1], k == 1);
				T.total.setText(self.totalText(T));
			} });
		};
		var names = ["Keep", "Exclude"];
		for (var k = 0; k < 2; k++) {
			var b = this.smallButton(names[k]);
			b.addActionListener(press(k));
			p.add(b);
			pair.push(b);
		}
		this.paintChoice(pair[0], T.choice[i] == 0);
		this.paintChoice(pair[1], T.choice[i] == 1);
		T.pairs.push(pair);
		return p;
	},
	// A section's note under its heading, a line per "\n", in card's rows from
	// y; returns the next row
	sectionNote: function(card, sec, y) {
		var awt = Packages.java.awt, O = OptionsSheet;
		if (this.str(sec.note) == "") return y;
		var sn = this.str(sec.note).split("\n");
		for (var q = 0; q < sn.length; q++) {
			var nlab = O.label(sn[q], O.face(awt.Font.PLAIN, 13), O.SOFT);
			var ng = new awt.GridBagConstraints();
			ng.gridx = 0; ng.gridy = y++; ng.gridwidth = 4; ng.anchor = awt.GridBagConstraints.NORTHWEST;
			ng.insets = new awt.Insets(q == 0 ? 6 : 0, 0, 0, 0);
			card.add(nlab, ng);
		}
		return y;
	},
	// A section's rows in card from row y, each opening on Exclude: the
	// sentence, the count, View, Keep and Exclude; returns the next row
	addRows: function(T, card, rows, y) {
		var awt = Packages.java.awt, sw = Packages.javax.swing, O = OptionsSheet;
		var W = awt.GridBagConstraints.WEST;
		for (var i = 0; i < rows.length; i++) {
			var r = { key: this.str(rows[i].key), head: this.str(rows[i].head), text: this.str(rows[i].text),
				n: parseInt(rows[i].n, 10) };
			var at = T.rows.length;
			T.rows.push(r);
			T.choice.push(1);
			this.place(card, O.sentence(r.head, r.text, false, this.ROW_TEXT_W), 0, y, W, 0, 1, 1);
			var cnt = O.label("<html><div align=right><b>" + r.n + "</b> of " + T.spec.of
				+ "<br><font color=#505050>images</font></div></html>", O.face(awt.Font.PLAIN, 13), O.INK);
			this.place(card, cnt, 1, y, awt.GridBagConstraints.EAST, 16, 0, 1);
			var vb = this.smallButton("View");
			vb.setBackground(new awt.Color(O.GREY));
			vb.setForeground(new awt.Color(O.INK));
			vb.setBorder(sw.BorderFactory.createCompoundBorder(
				sw.BorderFactory.createLineBorder(new awt.Color(O.EDGE), 1),
				sw.BorderFactory.createEmptyBorder(8, 16, 8, 16)));
			vb.addActionListener(this.viewPress(T, at));
			T.views.push(vb);
			this.place(card, vb, 2, y, W, 16, 0, 1);
			this.place(card, this.choiceButtons(T, at), 3, y, W, 24, 0, 1);
			y++;
		}
		return y;
	},
	// judge's rows file as one section's rows
	rowsOf: function(path) {
		var out = [];
		var ls = this.lines(this.readText(path));
		for (var i = 0; i < ls.length; i++) {
			var p = ls[i].split("\t");
			if (p.length < 4) continue;
			out.push({ key: p[0], head: p[1], text: p[2], n: p[3] });
		}
		return out;
	},
	build: function(spec) {
		var awt = Packages.java.awt, sw = Packages.javax.swing, O = OptionsSheet;
		var self = this;
		var T = { spec: spec, answer: null, rows: [], choice: [], pairs: [], views: [], viewFrames: [], buttons: [],
			members: this.membership(spec.members), viewLines: this.lines(this.readText(spec.view)),
			reply: new Packages.java.util.concurrent.atomic.AtomicReference(),
			latch: new Packages.java.util.concurrent.CountDownLatch(1) };
		var f = new sw.JFrame(this.str(spec.title));
		var ijFrame = Packages.ij.IJ.getInstance();
		if (ijFrame != null && ijFrame.getIconImage() != null) f.setIconImage(ijFrame.getIconImage());
		f.setDefaultCloseOperation(sw.WindowConstants.DO_NOTHING_ON_CLOSE);
		T.frame = f;
		var root = new sw.JPanel();
		root.setLayout(new sw.BoxLayout(root, sw.BoxLayout.Y_AXIS));
		root.setBackground(new awt.Color(O.BG));
		root.setBorder(sw.BorderFactory.createEmptyBorder(18, 20, 18, 20));
		// No heading: the title bar names the window
		var nl = this.str(spec.note).split("\n");
		if (this.str(spec.note) != "") {
			for (var n = 0; n < nl.length; n++) root.add(O.label(nl[n], O.face(awt.Font.PLAIN, 14), O.INK));
			root.add(sw.Box.createVerticalStrut(14));
		}
		var card = new sw.JPanel(new awt.GridBagLayout());
		card.setBackground(new awt.Color(O.CARD));
		card.setBorder(sw.BorderFactory.createCompoundBorder(
			sw.BorderFactory.createLineBorder(new awt.Color(O.FRAME), 1),
			sw.BorderFactory.createEmptyBorder(6, 12, 6, 12)));
		card.setAlignmentX(0);
		var secs = spec.sections ? spec.sections : [];
		if (this.str(spec.rowsFile) != "") secs = [{ head: this.str(spec.rowsHead), note: this.str(spec.rowsNote), rows: this.rowsOf(spec.rowsFile) }];
		var y = 0, drawn = 0;
		for (var s = 0; s < secs.length; s++) {
			var sec = secs[s];
			var rows = sec.rows ? sec.rows : [];
			if (rows.length == 0) continue;
			var hd = O.heading(this.str(sec.head), "");
			var hg = new awt.GridBagConstraints();
			hg.gridx = 0; hg.gridy = y++; hg.gridwidth = 4;
			hg.anchor = awt.GridBagConstraints.NORTHWEST; hg.fill = awt.GridBagConstraints.HORIZONTAL;
			hg.insets = new awt.Insets(drawn == 0 ? 6 : 20, 0, 2, 0);
			card.add(hd, hg);
			drawn++;
			y = this.sectionNote(card, sec, y);
			y = this.addRows(T, card, rows, y);
		}
		if (drawn > 0) root.add(card);
		// Kept for Options sheet's fitHeight, which scrolls the rows of a window
		// taller than the screen
		T.root = root;
		T.card = card;
		root.add(sw.Box.createVerticalStrut(10));
		T.total = O.label(" ", O.face(awt.Font.BOLD, 13), O.INK);
		T.total.setText(this.totalText(T));
		root.add(T.total);
		root.add(sw.Box.createVerticalStrut(14));
		var brow = new sw.JPanel(new awt.FlowLayout(awt.FlowLayout.LEFT, 0, 0));
		brow.setOpaque(false);
		brow.setAlignmentX(0);
		var go = O.button("Continue", true);
		go.addActionListener(new awt.event.ActionListener({ actionPerformed: function(e) {
			self.closeViews(T);
			O.finish(T, self.answer(T));
		} }));
		brow.add(go);
		T.buttons.push(go);
		root.add(brow);
		f.getRootPane().setDefaultButton(go);
		var none = function(e) {};
		f.addWindowListener(new awt.event.WindowListener({
			windowClosing: function(e) { self.closeViews(T); O.finish(T, "CLOSED"); },
			windowOpened: none, windowClosed: none, windowIconified: none,
			windowDeiconified: none, windowActivated: none, windowDeactivated: none
		}));
		f.setContentPane(root);
		f.pack();
		return T;
	},
	answer: function(T) {
		var out = [];
		for (var i = 0; i < T.rows.length; i++) out.push(T.rows[i].key + "=" + (T.choice[i] == 1 ? "exclude" : "keep"));
		out.push("button=Continue");
		return out.join("\n");
	},
	viewPress: function(T, i) {
		var self = this;
		return new Packages.java.awt.event.ActionListener({ actionPerformed: function(e) {
			if (T.answer != null) return;
			var V = self.viewBuild(T, i);
			var f = V.frame;
			T.viewFrames.push(f);
			f.setLocationRelativeTo(T.frame);
			f.setVisible(true);
		} });
	},
	// Every View still open goes with the window that opened it
	closeViews: function(T) {
		for (var i = 0; i < T.viewFrames.length; i++) {
			try { T.viewFrames[i].dispose(); } catch (e) { /* already gone */ }
		}
		T.viewFrames = [];
	},
	// Row i's images, from the view file: "<key>\tH", "\tR", "\tI" lines
	viewData: function(T, key) {
		var d = { heads: [], rep: [], items: [] };
		for (var i = 0; i < T.viewLines.length; i++) {
			var p = T.viewLines[i].split("\t");
			if (p[0] != key || p.length < 2) continue;
			if (p[1] == "H") d.heads = p.slice(2);
			else if (p[1] == "R") d.rep = p.slice(2);
			else if (p[1] == "I" && p.length >= 4) d.items.push({ image: p[3], cells: p.slice(4) });
		}
		return d;
	},
	// THE VIEW: the row's images in a table, the representative's values above
	// it, a differing value in bold blue; Close. Built and shown in the
	// script, so a View needs no round trip to the program
	viewBuild: function(T, i) {
		var awt = Packages.java.awt, sw = Packages.javax.swing, O = OptionsSheet;
		var r = T.rows[i];
		var d = this.viewData(T, r.key);
		// The row and its count in the title bar, with no heading in the window
		// to repeat it
		var f = new sw.JFrame(r.head + ", " + d.items.length + (d.items.length == 1 ? " image" : " images"));
		f.setDefaultCloseOperation(sw.WindowConstants.DISPOSE_ON_CLOSE);
		var root = new sw.JPanel();
		root.setLayout(new sw.BoxLayout(root, sw.BoxLayout.Y_AXIS));
		root.setBackground(new awt.Color(O.BG));
		root.setBorder(sw.BorderFactory.createEmptyBorder(18, 20, 18, 20));
		if (d.rep.length > 0) {
			var rp = [];
			for (var k = 0; k < d.rep.length; k++) rp.push((d.heads.length > 1 ? d.heads[k] + " " : "") + d.rep[k]);
			root.add(O.label("The representative image: " + rp.join(this.DOT), O.face(awt.Font.PLAIN, 14), O.INK));
			root.add(sw.Box.createVerticalStrut(12));
		}
		var cols = ["Image"].concat(d.heads);
		var model = new sw.table.DefaultTableModel(d.items.length | 0, cols.length | 0);
		var names = new Packages.java.util.Vector();
		for (var c = 0; c < cols.length; c++) names.add("" + cols[c]);
		model.setColumnIdentifiers(names);
		var marks = [];
		for (var j = 0; j < d.items.length; j++) {
			model.setValueAt("" + d.items[j].image, j, 0);
			var mk = [false];
			for (var x = 0; x < d.heads.length; x++) {
				var cell = (x < d.items[j].cells.length) ? d.items[j].cells[x] : "";
				var diff = cell.indexOf("d:") == 0;
				if (cell.indexOf("d:") == 0 || cell.indexOf("s:") == 0) cell = cell.substring(2);
				model.setValueAt(cell, j, x + 1);
				mk.push(diff);
			}
			marks.push(mk);
		}
		var table = new sw.JTable(model);
		table.setFont(O.face(awt.Font.PLAIN, 13));
		table.setRowHeight(22);
		table.setShowGrid(false);
		table.setIntercellSpacing(new awt.Dimension(0, 0));
		table.setDefaultEditor(Packages.java.lang.Class.forName("java.lang.Object"), null);
		table.getTableHeader().setFont(O.face(awt.Font.BOLD, 13));
		table.getTableHeader().setReorderingAllowed(false);
		var rend = new sw.table.TableCellRenderer({
			getTableCellRendererComponent: function(t, v, sel, foc, row, col) {
				var l = new sw.JLabel(" " + (v == null ? "" : v));
				l.setOpaque(true);
				l.setBackground(new awt.Color((row % 2) ? 0xF7F7F7 : 0xFFFFFF));
				var odd = (row < marks.length && col < marks[row].length) ? marks[row][col] : false;
				l.setFont(O.face(odd ? awt.Font.BOLD : awt.Font.PLAIN, 13));
				l.setForeground(new awt.Color(odd ? O.BLUE : O.INK));
				return l;
			}
		});
		var cm = table.getColumnModel();
		for (var c2 = 0; c2 < cols.length; c2++) {
			cm.getColumn(c2).setCellRenderer(rend);
			cm.getColumn(c2).setPreferredWidth(c2 == 0 ? 300 : 160);
		}
		var sp = new sw.JScrollPane(table);
		var width = 300 + 160 * d.heads.length;
		sp.setPreferredSize(new awt.Dimension(Math.min(width, 1200) | 0, Math.min(22 * d.items.length + 28, 22 * 18 + 28) | 0));
		sp.setAlignmentX(0);
		sp.setBorder(sw.BorderFactory.createLineBorder(new awt.Color(O.FRAME), 1));
		root.add(sp);
		root.add(sw.Box.createVerticalStrut(14));
		var row = new sw.JPanel(new awt.FlowLayout(awt.FlowLayout.LEFT, 0, 0));
		row.setOpaque(false);
		row.setAlignmentX(0);
		var close = O.button("Close", true);
		close.addActionListener(new awt.event.ActionListener({ actionPerformed: function(e) { f.dispose(); } }));
		row.add(close);
		root.add(row);
		f.getRootPane().setDefaultButton(close);
		f.setContentPane(root);
		f.pack();
		return { frame: f, table: table, model: model, marks: marks, close: close };
	},
	review: function(spec) {
		var self = this;
		return OptionsSheet.present(spec, function(s) { return self.build(s); });
	}
};
